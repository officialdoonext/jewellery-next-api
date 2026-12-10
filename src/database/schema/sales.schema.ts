import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { tenantOwnedColumns } from './base.columns';
import { branches } from './branches.schema';
import { customers } from './customers.schema';
import {
  exchangeStatusEnum,
  invoicePaymentStatusEnum,
  invoiceSequenceDocTypeEnum,
  invoiceStatusEnum,
  makingChargeTypeEnum,
  orderStatusEnum,
  paymentMethodEnum,
  paymentStatusEnum,
  paymentTransactionTypeEnum,
  pricingMethodEnum,
  quotationStatusEnum,
  refundStatusEnum,
  salesReturnStatusEnum,
  wastageTypeEnum,
} from './enums';
import { productBarcodes, products, productVariants } from './products.schema';
import { branchScopedIsolationPolicies } from './rls.helpers';
import { tenants } from './tenants.schema';
import { users } from './users.schema';

export const invoiceSequences = pgTable(
  'invoice_sequences',
  {
    ...tenantOwnedColumns(),
    branchId: uuid('branch_id').notNull(),
    documentType: invoiceSequenceDocTypeEnum('document_type').default('INVOICE').notNull(),
    financialYear: varchar('financial_year', { length: 16 }).notNull(),
    prefix: varchar('prefix', { length: 24 }).notNull(),
    currentNumber: integer('current_number').default(0).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_invoice_sequences_tenant_branch',
      columns: [t.tenantId, t.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('cascade'),
    uniqueIndex('uq_invoice_sequences_scope').on(
      t.tenantId,
      t.branchId,
      t.documentType,
      t.financialYear,
    ),
    check('chk_invoice_sequences_non_negative', sql`${t.currentNumber} >= 0`),
    ...branchScopedIsolationPolicies(t.tenantId, t.branchId),
  ],
).enableRLS();

export const quotations = pgTable(
  'quotations',
  {
    ...tenantOwnedColumns(),
    branchId: uuid('branch_id').notNull(),
    customerId: uuid('customer_id').notNull(),
    quotationNumber: varchar('quotation_number', { length: 64 }).notNull(),
    quotationDate: date('quotation_date').notNull(),
    expiryDate: date('expiry_date').notNull(),
    status: quotationStatusEnum('status').default('DRAFT').notNull(),
    currencyCode: varchar('currency_code', { length: 3 }).default('INR').notNull(),
    subtotalAmount: numeric('subtotal_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    discountAmount: numeric('discount_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    taxableAmount: numeric('taxable_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    taxAmount: numeric('tax_amount', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    roundOffAmount: numeric('round_off_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    grandTotal: numeric('grand_total', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    convertedOrderId: uuid('converted_order_id'),
    convertedInvoiceId: uuid('converted_invoice_id'),
    notes: text('notes'),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
  },
  (t) => [
    foreignKey({
      name: 'fk_quotations_tenant',
      columns: [t.tenantId],
      foreignColumns: [tenants.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_quotations_tenant_branch',
      columns: [t.tenantId, t.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_quotations_tenant_customer',
      columns: [t.tenantId, t.customerId],
      foreignColumns: [customers.tenantId, customers.id],
    }).onDelete('restrict'),
    uniqueIndex('uq_quotations_tenant_number').on(t.tenantId, t.quotationNumber),
    unique('uq_quotations_tenant_id_id').on(t.tenantId, t.id),
    index('idx_quotations_tenant_branch_created').on(t.tenantId, t.branchId, t.createdAt),
    index('idx_quotations_tenant_customer_status').on(t.tenantId, t.customerId, t.status),
    check('chk_quotations_totals_non_neg', sql`${t.grandTotal} >= 0 AND ${t.discountAmount} >= 0`),
    ...branchScopedIsolationPolicies(t.tenantId, t.branchId),
  ],
).enableRLS();

export const quotationItems = pgTable(
  'quotation_items',
  {
    ...tenantOwnedColumns(),
    branchId: uuid('branch_id').notNull(),
    quotationId: uuid('quotation_id').notNull(),
    productId: uuid('product_id').notNull(),
    variantId: uuid('variant_id'),
    barcode: varchar('barcode', { length: 64 }),
    itemName: varchar('item_name', { length: 200 }).notNull(),
    purityCode: varchar('purity_code', { length: 32 }).notNull(),
    quantity: integer('quantity').default(1).notNull(),
    pricingMethod: pricingMethodEnum('pricing_method').default('WEIGHT_BASED').notNull(),
    grossWeight: numeric('gross_weight', { precision: 12, scale: 4 }).default('0.0000').notNull(),
    stoneWeight: numeric('stone_weight', { precision: 12, scale: 4 }).default('0.0000').notNull(),
    netWeight: numeric('net_weight', { precision: 12, scale: 4 }).default('0.0000').notNull(),
    metalRatePerGram: numeric('metal_rate_per_gram', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    metalValue: numeric('metal_value', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    wastageType: wastageTypeEnum('wastage_type').default('PERCENTAGE').notNull(),
    wastageValue: numeric('wastage_value', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    wastageAmount: numeric('wastage_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    makingChargeType: makingChargeTypeEnum('making_charge_type').default('PERCENTAGE').notNull(),
    makingChargeInput: numeric('making_charge_input', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    makingChargeAmount: numeric('making_charge_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    stoneValue: numeric('stone_value', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    discountAmount: numeric('discount_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    taxableAmount: numeric('taxable_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    gstRate: numeric('gst_rate', { precision: 8, scale: 4 }).default('3.0000').notNull(),
    gstAmount: numeric('gst_amount', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    lineTotal: numeric('line_total', { precision: 18, scale: 4 }).default('0.0000').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_quotation_items_tenant_quotation',
      columns: [t.tenantId, t.quotationId],
      foreignColumns: [quotations.tenantId, quotations.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_quotation_items_tenant_product',
      columns: [t.tenantId, t.productId],
      foreignColumns: [products.tenantId, products.id],
    }).onDelete('restrict'),
    index('idx_quotation_items_tenant_quotation').on(t.tenantId, t.quotationId),
    check('chk_quotation_items_qty_pos', sql`${t.quantity} > 0`),
    ...branchScopedIsolationPolicies(t.tenantId, t.branchId),
  ],
).enableRLS();

export const orders = pgTable(
  'orders',
  {
    ...tenantOwnedColumns(),
    branchId: uuid('branch_id').notNull(),
    customerId: uuid('customer_id').notNull(),
    quotationId: uuid('quotation_id'),
    orderNumber: varchar('order_number', { length: 64 }).notNull(),
    orderDate: date('order_date').notNull(),
    expectedDeliveryDate: date('expected_delivery_date'),
    status: orderStatusEnum('status').default('PENDING').notNull(),
    currencyCode: varchar('currency_code', { length: 3 }).default('INR').notNull(),
    estimatedTotal: numeric('estimated_total', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    advancePaid: numeric('advance_paid', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    remainingAmount: numeric('remaining_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    assignedEmployeeId: uuid('assigned_employee_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    statusHistory: jsonb('status_history')
      .$type<Array<{ status: string; changedAt: string; changedBy: string; notes?: string }>>()
      .default([])
      .notNull(),
    notes: text('notes'),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
  },
  (t) => [
    foreignKey({
      name: 'fk_orders_tenant_branch',
      columns: [t.tenantId, t.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_orders_tenant_customer',
      columns: [t.tenantId, t.customerId],
      foreignColumns: [customers.tenantId, customers.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_orders_tenant_quotation',
      columns: [t.tenantId, t.quotationId],
      foreignColumns: [quotations.tenantId, quotations.id],
    }).onDelete('set null'),
    uniqueIndex('uq_orders_tenant_number').on(t.tenantId, t.orderNumber),
    unique('uq_orders_tenant_id_id').on(t.tenantId, t.id),
    index('idx_orders_tenant_branch_status_created').on(
      t.tenantId,
      t.branchId,
      t.status,
      t.createdAt,
    ),
    index('idx_orders_tenant_customer').on(t.tenantId, t.customerId),
    check(
      'chk_orders_amounts',
      sql`${t.estimatedTotal} >= 0 AND ${t.advancePaid} >= 0 AND ${t.remainingAmount} >= 0`,
    ),
    ...branchScopedIsolationPolicies(t.tenantId, t.branchId),
  ],
).enableRLS();

export const orderItems = pgTable(
  'order_items',
  {
    ...tenantOwnedColumns(),
    branchId: uuid('branch_id').notNull(),
    orderId: uuid('order_id').notNull(),
    productId: uuid('product_id'),
    itemDescription: varchar('item_description', { length: 255 }).notNull(),
    purityCode: varchar('purity_code', { length: 32 }).notNull(),
    estimatedGrossWeight: numeric('estimated_gross_weight', { precision: 12, scale: 4 })
      .default('0.0000')
      .notNull(),
    estimatedNetWeight: numeric('estimated_net_weight', { precision: 12, scale: 4 })
      .default('0.0000')
      .notNull(),
    quantity: integer('quantity').default(1).notNull(),
    customSpecifications: jsonb('custom_specifications')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    estimatedPrice: numeric('estimated_price', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_order_items_tenant_order',
      columns: [t.tenantId, t.orderId],
      foreignColumns: [orders.tenantId, orders.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_order_items_tenant_product',
      columns: [t.tenantId, t.productId],
      foreignColumns: [products.tenantId, products.id],
    }).onDelete('set null'),
    index('idx_order_items_tenant_order').on(t.tenantId, t.orderId),
    check('chk_order_items_qty_pos', sql`${t.quantity} > 0`),
    ...branchScopedIsolationPolicies(t.tenantId, t.branchId),
  ],
).enableRLS();

export const invoices = pgTable(
  'invoices',
  {
    ...tenantOwnedColumns(),
    branchId: uuid('branch_id').notNull(),
    customerId: uuid('customer_id').notNull(),
    orderId: uuid('order_id'),
    quotationId: uuid('quotation_id'),
    invoiceNumber: varchar('invoice_number', { length: 64 }).notNull(),
    financialYear: varchar('financial_year', { length: 16 }).notNull(),
    invoiceDate: date('invoice_date').notNull(),
    status: invoiceStatusEnum('status').default('DRAFT').notNull(),
    paymentStatus: invoicePaymentStatusEnum('payment_status').default('UNPAID').notNull(),
    currencyCode: varchar('currency_code', { length: 3 }).default('INR').notNull(),
    totalGrossWeight: numeric('total_gross_weight', { precision: 14, scale: 4 })
      .default('0.0000')
      .notNull(),
    totalStoneWeight: numeric('total_stone_weight', { precision: 14, scale: 4 })
      .default('0.0000')
      .notNull(),
    totalNetWeight: numeric('total_net_weight', { precision: 14, scale: 4 })
      .default('0.0000')
      .notNull(),
    totalMetalValue: numeric('total_metal_value', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    totalMakingCharges: numeric('total_making_charges', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    totalWastageAmount: numeric('total_wastage_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    totalStoneValue: numeric('total_stone_value', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    discountAmount: numeric('discount_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    discountApprovedBy: uuid('discount_approved_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    taxableAmount: numeric('taxable_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    taxAmount: numeric('tax_amount', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    roundOffAmount: numeric('round_off_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    grandTotal: numeric('grand_total', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    paidAmount: numeric('paid_amount', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    balanceDue: numeric('balance_due', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 128 }),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    confirmedByUserId: uuid('confirmed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledByUserId: uuid('cancelled_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    cancellationReason: text('cancellation_reason'),
    pdfStorageKey: varchar('pdf_storage_key', { length: 512 }),
    pricingSnapshot: jsonb('pricing_snapshot')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    notes: text('notes'),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
  },
  (t) => [
    foreignKey({
      name: 'fk_invoices_tenant',
      columns: [t.tenantId],
      foreignColumns: [tenants.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_invoices_tenant_branch',
      columns: [t.tenantId, t.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_invoices_tenant_customer',
      columns: [t.tenantId, t.customerId],
      foreignColumns: [customers.tenantId, customers.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_invoices_tenant_order',
      columns: [t.tenantId, t.orderId],
      foreignColumns: [orders.tenantId, orders.id],
    }).onDelete('set null'),
    foreignKey({
      name: 'fk_invoices_tenant_quotation',
      columns: [t.tenantId, t.quotationId],
      foreignColumns: [quotations.tenantId, quotations.id],
    }).onDelete('set null'),
    uniqueIndex('uq_invoices_tenant_number').on(t.tenantId, t.invoiceNumber),
    uniqueIndex('uq_invoices_tenant_idempotency')
      .on(t.tenantId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    unique('uq_invoices_tenant_id_id').on(t.tenantId, t.id),
    index('idx_invoices_tenant_branch_created').on(t.tenantId, t.branchId, t.createdAt),
    index('idx_invoices_tenant_customer_created').on(t.tenantId, t.customerId, t.createdAt),
    index('idx_invoices_tenant_status_payment').on(t.tenantId, t.status, t.paymentStatus),
    check(
      'chk_invoices_amounts_non_neg',
      sql`${t.grandTotal} >= 0 AND ${t.paidAmount} >= 0 AND ${t.balanceDue} >= 0 AND ${t.discountAmount} >= 0`,
    ),
    ...branchScopedIsolationPolicies(t.tenantId, t.branchId),
  ],
).enableRLS();

export const invoiceItems = pgTable(
  'invoice_items',
  {
    ...tenantOwnedColumns(),
    branchId: uuid('branch_id').notNull(),
    invoiceId: uuid('invoice_id').notNull(),
    productId: uuid('product_id').notNull(),
    variantId: uuid('variant_id'),
    barcodeId: uuid('barcode_id'),
    barcode: varchar('barcode', { length: 64 }),
    itemName: varchar('item_name', { length: 200 }).notNull(),
    productCode: varchar('product_code', { length: 64 }).notNull(),
    hsnCode: varchar('hsn_code', { length: 16 }).default('7113').notNull(),
    purityCode: varchar('purity_code', { length: 32 }).notNull(),
    quantity: integer('quantity').default(1).notNull(),
    pricingMethod: pricingMethodEnum('pricing_method').default('WEIGHT_BASED').notNull(),
    grossWeight: numeric('gross_weight', { precision: 12, scale: 4 }).default('0.0000').notNull(),
    stoneWeight: numeric('stone_weight', { precision: 12, scale: 4 }).default('0.0000').notNull(),
    netWeight: numeric('net_weight', { precision: 12, scale: 4 }).default('0.0000').notNull(),
    appliedGoldRatePerGram: numeric('applied_gold_rate_per_gram', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    metalValue: numeric('metal_value', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    wastageType: wastageTypeEnum('wastage_type').default('PERCENTAGE').notNull(),
    wastageValue: numeric('wastage_value', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    wastageWeight: numeric('wastage_weight', { precision: 12, scale: 4 })
      .default('0.0000')
      .notNull(),
    wastageAmount: numeric('wastage_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    makingChargeType: makingChargeTypeEnum('making_charge_type').default('PERCENTAGE').notNull(),
    makingChargeInput: numeric('making_charge_input', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    makingChargeAmount: numeric('making_charge_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    stoneValue: numeric('stone_value', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    discountAmount: numeric('discount_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    taxableAmount: numeric('taxable_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    gstRate: numeric('gst_rate', { precision: 8, scale: 4 }).default('3.0000').notNull(),
    gstAmount: numeric('gst_amount', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    lineTotal: numeric('line_total', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    returnedQuantity: integer('returned_quantity').default(0).notNull(),
    returnedWeight: numeric('returned_weight', { precision: 12, scale: 4 })
      .default('0.0000')
      .notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_invoice_items_tenant_invoice',
      columns: [t.tenantId, t.invoiceId],
      foreignColumns: [invoices.tenantId, invoices.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_invoice_items_tenant_product',
      columns: [t.tenantId, t.productId],
      foreignColumns: [products.tenantId, products.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_invoice_items_tenant_variant',
      columns: [t.tenantId, t.variantId],
      foreignColumns: [productVariants.tenantId, productVariants.id],
    }).onDelete('set null'),
    foreignKey({
      name: 'fk_invoice_items_tenant_barcode',
      columns: [t.tenantId, t.barcodeId],
      foreignColumns: [productBarcodes.tenantId, productBarcodes.id],
    }).onDelete('set null'),
    unique('uq_invoice_items_tenant_id_id').on(t.tenantId, t.id),
    index('idx_invoice_items_tenant_invoice').on(t.tenantId, t.invoiceId),
    check(
      'chk_invoice_items_qty_weights',
      sql`${t.quantity} > 0 AND ${t.returnedQuantity} >= 0 AND ${t.returnedQuantity} <= ${t.quantity} AND ${t.grossWeight} >= 0 AND ${t.netWeight} >= 0`,
    ),
    ...branchScopedIsolationPolicies(t.tenantId, t.branchId),
  ],
).enableRLS();

export const invoicePayments = pgTable(
  'invoice_payments',
  {
    ...tenantOwnedColumns(),
    branchId: uuid('branch_id').notNull(),
    invoiceId: uuid('invoice_id'),
    orderId: uuid('order_id'),
    customerId: uuid('customer_id').notNull(),
    receiptNumber: varchar('receipt_number', { length: 64 }).notNull(),
    paymentMethod: paymentMethodEnum('payment_method').notNull(),
    status: paymentStatusEnum('status').default('VERIFIED').notNull(),
    amount: numeric('amount', { precision: 18, scale: 4 }).notNull(),
    isAdvance: boolean('is_advance').default(false).notNull(),
    gatewayReference: varchar('gateway_reference', { length: 128 }),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    verifiedByUserId: uuid('verified_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    idempotencyKey: varchar('idempotency_key', { length: 128 }),
    notes: text('notes'),
    collectedByUserId: uuid('collected_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
  },
  (t) => [
    foreignKey({
      name: 'fk_invoice_payments_tenant_branch',
      columns: [t.tenantId, t.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_invoice_payments_tenant_invoice',
      columns: [t.tenantId, t.invoiceId],
      foreignColumns: [invoices.tenantId, invoices.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_invoice_payments_tenant_order',
      columns: [t.tenantId, t.orderId],
      foreignColumns: [orders.tenantId, orders.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_invoice_payments_tenant_customer',
      columns: [t.tenantId, t.customerId],
      foreignColumns: [customers.tenantId, customers.id],
    }).onDelete('restrict'),
    uniqueIndex('uq_invoice_payments_tenant_receipt').on(t.tenantId, t.receiptNumber),
    uniqueIndex('uq_invoice_payments_tenant_idempotency')
      .on(t.tenantId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    unique('uq_invoice_payments_tenant_id_id').on(t.tenantId, t.id),
    index('idx_invoice_payments_tenant_invoice').on(t.tenantId, t.invoiceId),
    index('idx_invoice_payments_tenant_customer_created').on(t.tenantId, t.customerId, t.createdAt),
    check('chk_invoice_payments_amount_pos', sql`${t.amount} > 0`),
    ...branchScopedIsolationPolicies(t.tenantId, t.branchId),
  ],
).enableRLS();

export const paymentTransactions = pgTable(
  'payment_transactions',
  {
    ...tenantOwnedColumns(),
    branchId: uuid('branch_id').notNull(),
    customerId: uuid('customer_id').notNull(),
    invoiceId: uuid('invoice_id'),
    orderId: uuid('order_id'),
    invoicePaymentId: uuid('invoice_payment_id'),
    transactionType: paymentTransactionTypeEnum('transaction_type').notNull(),
    paymentMethod: paymentMethodEnum('payment_method').notNull(),
    status: paymentStatusEnum('status').notNull(),
    amount: numeric('amount', { precision: 18, scale: 4 }).notNull(),
    externalReference: varchar('external_reference', { length: 128 }),
    idempotencyKey: varchar('idempotency_key', { length: 128 }),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}).notNull(),
    recordedByUserId: uuid('recorded_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
  },
  (t) => [
    foreignKey({
      name: 'fk_payment_transactions_tenant_branch',
      columns: [t.tenantId, t.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_payment_transactions_tenant_customer',
      columns: [t.tenantId, t.customerId],
      foreignColumns: [customers.tenantId, customers.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_payment_transactions_tenant_payment',
      columns: [t.tenantId, t.invoicePaymentId],
      foreignColumns: [invoicePayments.tenantId, invoicePayments.id],
    }).onDelete('restrict'),
    uniqueIndex('uq_payment_transactions_tenant_idempotency')
      .on(t.tenantId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    index('idx_payment_transactions_tenant_branch_created').on(t.tenantId, t.branchId, t.createdAt),
    index('idx_payment_transactions_tenant_customer_created').on(
      t.tenantId,
      t.customerId,
      t.createdAt,
    ),
    check('chk_payment_transactions_amount_pos', sql`${t.amount} > 0`),
    ...branchScopedIsolationPolicies(t.tenantId, t.branchId),
  ],
).enableRLS();

export const salesReturns = pgTable(
  'sales_returns',
  {
    ...tenantOwnedColumns(),
    branchId: uuid('branch_id').notNull(),
    customerId: uuid('customer_id').notNull(),
    originalInvoiceId: uuid('original_invoice_id').notNull(),
    returnNumber: varchar('return_number', { length: 64 }).notNull(),
    returnDate: date('return_date').notNull(),
    status: salesReturnStatusEnum('status').default('PENDING_INSPECTION').notNull(),
    totalReturnedWeight: numeric('total_returned_weight', { precision: 14, scale: 4 })
      .default('0.0000')
      .notNull(),
    grossReturnValuation: numeric('gross_return_valuation', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    deductionAmount: numeric('deduction_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    netRefundableAmount: numeric('net_refundable_amount', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    reason: text('reason').notNull(),
    inspectedByUserId: uuid('inspected_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    inspectedAt: timestamp('inspected_at', { withTimezone: true }),
    inspectionNotes: text('inspection_notes'),
    approvedByUserId: uuid('approved_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    restocked: boolean('restocked').default(false).notNull(),
    restockedAt: timestamp('restocked_at', { withTimezone: true }),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
  },
  (t) => [
    foreignKey({
      name: 'fk_sales_returns_tenant_branch',
      columns: [t.tenantId, t.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_sales_returns_tenant_customer',
      columns: [t.tenantId, t.customerId],
      foreignColumns: [customers.tenantId, customers.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_sales_returns_tenant_invoice',
      columns: [t.tenantId, t.originalInvoiceId],
      foreignColumns: [invoices.tenantId, invoices.id],
    }).onDelete('restrict'),
    uniqueIndex('uq_sales_returns_tenant_number').on(t.tenantId, t.returnNumber),
    unique('uq_sales_returns_tenant_id_id').on(t.tenantId, t.id),
    index('idx_sales_returns_tenant_branch_created').on(t.tenantId, t.branchId, t.createdAt),
    check(
      'chk_sales_returns_amounts',
      sql`${t.totalReturnedWeight} >= 0 AND ${t.netRefundableAmount} >= 0 AND ${t.deductionAmount} >= 0`,
    ),
    ...branchScopedIsolationPolicies(t.tenantId, t.branchId),
  ],
).enableRLS();

export const salesReturnItems = pgTable(
  'sales_return_items',
  {
    ...tenantOwnedColumns(),
    branchId: uuid('branch_id').notNull(),
    salesReturnId: uuid('sales_return_id').notNull(),
    originalInvoiceItemId: uuid('original_invoice_item_id').notNull(),
    productId: uuid('product_id').notNull(),
    variantId: uuid('variant_id'),
    quantity: integer('quantity').notNull(),
    returnedGrossWeight: numeric('returned_gross_weight', { precision: 12, scale: 4 }).notNull(),
    returnedNetWeight: numeric('returned_net_weight', { precision: 12, scale: 4 }).notNull(),
    returnValuation: numeric('return_valuation', { precision: 18, scale: 4 }).notNull(),
    restockVerified: boolean('restock_verified').default(false).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_sales_return_items_tenant_return',
      columns: [t.tenantId, t.salesReturnId],
      foreignColumns: [salesReturns.tenantId, salesReturns.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_sales_return_items_tenant_inv_item',
      columns: [t.tenantId, t.originalInvoiceItemId],
      foreignColumns: [invoiceItems.tenantId, invoiceItems.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_sales_return_items_tenant_product',
      columns: [t.tenantId, t.productId],
      foreignColumns: [products.tenantId, products.id],
    }).onDelete('restrict'),
    index('idx_sales_return_items_tenant_return').on(t.tenantId, t.salesReturnId),
    check('chk_sales_return_items_qty_pos', sql`${t.quantity} > 0 AND ${t.returnValuation} >= 0`),
    ...branchScopedIsolationPolicies(t.tenantId, t.branchId),
  ],
).enableRLS();

export const exchanges = pgTable(
  'exchanges',
  {
    ...tenantOwnedColumns(),
    branchId: uuid('branch_id').notNull(),
    customerId: uuid('customer_id').notNull(),
    salesReturnId: uuid('sales_return_id').notNull(),
    replacementInvoiceId: uuid('replacement_invoice_id').notNull(),
    exchangeNumber: varchar('exchange_number', { length: 64 }).notNull(),
    status: exchangeStatusEnum('status').default('COMPLETED').notNull(),
    returnedValuation: numeric('returned_valuation', { precision: 18, scale: 4 }).notNull(),
    newInvoiceTotal: numeric('new_invoice_total', { precision: 18, scale: 4 }).notNull(),
    netDifferenceAmount: numeric('net_difference_amount', { precision: 18, scale: 4 }).notNull(),
    additionalPaymentDue: numeric('additional_payment_due', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    refundDue: numeric('refund_due', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    notes: text('notes'),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
  },
  (t) => [
    foreignKey({
      name: 'fk_exchanges_tenant_branch',
      columns: [t.tenantId, t.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_exchanges_tenant_customer',
      columns: [t.tenantId, t.customerId],
      foreignColumns: [customers.tenantId, customers.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_exchanges_tenant_return',
      columns: [t.tenantId, t.salesReturnId],
      foreignColumns: [salesReturns.tenantId, salesReturns.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_exchanges_tenant_invoice',
      columns: [t.tenantId, t.replacementInvoiceId],
      foreignColumns: [invoices.tenantId, invoices.id],
    }).onDelete('restrict'),
    uniqueIndex('uq_exchanges_tenant_number').on(t.tenantId, t.exchangeNumber),
    uniqueIndex('uq_exchanges_tenant_return').on(t.tenantId, t.salesReturnId),
    index('idx_exchanges_tenant_branch_created').on(t.tenantId, t.branchId, t.createdAt),
    check(
      'chk_exchanges_amounts_non_neg',
      sql`${t.additionalPaymentDue} >= 0 AND ${t.refundDue} >= 0`,
    ),
    ...branchScopedIsolationPolicies(t.tenantId, t.branchId),
  ],
).enableRLS();

export const refunds = pgTable(
  'refunds',
  {
    ...tenantOwnedColumns(),
    branchId: uuid('branch_id').notNull(),
    customerId: uuid('customer_id').notNull(),
    invoiceId: uuid('invoice_id'),
    salesReturnId: uuid('sales_return_id'),
    refundNumber: varchar('refund_number', { length: 64 }).notNull(),
    refundMethod: paymentMethodEnum('refund_method').notNull(),
    status: refundStatusEnum('status').default('PENDING_APPROVAL').notNull(),
    amount: numeric('amount', { precision: 18, scale: 4 }).notNull(),
    reason: text('reason').notNull(),
    gatewayReference: varchar('gateway_reference', { length: 128 }),
    idempotencyKey: varchar('idempotency_key', { length: 128 }),
    requestedByUserId: uuid('requested_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    approvedByUserId: uuid('approved_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: 'fk_refunds_tenant_branch',
      columns: [t.tenantId, t.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_refunds_tenant_customer',
      columns: [t.tenantId, t.customerId],
      foreignColumns: [customers.tenantId, customers.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_refunds_tenant_invoice',
      columns: [t.tenantId, t.invoiceId],
      foreignColumns: [invoices.tenantId, invoices.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_refunds_tenant_return',
      columns: [t.tenantId, t.salesReturnId],
      foreignColumns: [salesReturns.tenantId, salesReturns.id],
    }).onDelete('restrict'),
    uniqueIndex('uq_refunds_tenant_number').on(t.tenantId, t.refundNumber),
    uniqueIndex('uq_refunds_tenant_idempotency')
      .on(t.tenantId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    index('idx_refunds_tenant_branch_status').on(t.tenantId, t.branchId, t.status),
    check('chk_refunds_amount_pos', sql`${t.amount} > 0`),
    ...branchScopedIsolationPolicies(t.tenantId, t.branchId),
  ],
).enableRLS();
