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
import { branchScopedColumns, tenantOwnedColumns } from './base.columns';
import { branches } from './branches.schema';
import {
  inventoryMovementTypeEnum,
  rateStatusEnum,
  stockAdjustmentStatusEnum,
  stockAdjustmentTypeEnum,
  stockAuditStatusEnum,
  stockTransferStatusEnum,
  warehouseTypeEnum,
} from './enums';
import { productBarcodes, products, productVariants, purityMasters } from './products.schema';
import {
  branchScopedIsolationPolicies,
  rlsCurrentTenantId,
  rlsCurrentUserId,
  rlsHasAllBranchAccess,
  rlsIsSuperAdmin,
  tenantIsolationPolicies,
} from './rls.helpers';
import { pgPolicy } from 'drizzle-orm/pg-core';
import { users } from './users.schema';

export const goldRates = pgTable(
  'gold_rates',
  {
    ...tenantOwnedColumns(),
    branchId: uuid('branch_id'),
    purityId: uuid('purity_id').notNull(),
    rateDate: date('rate_date').notNull(),
    effectiveFrom: timestamp('effective_from', { withTimezone: true }).defaultNow().notNull(),
    ratePerGram: numeric('rate_per_gram', { precision: 18, scale: 4 }).notNull(),
    status: rateStatusEnum('status').default('PENDING_APPROVAL').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: 'fk_gold_rates_tenant_branch',
      columns: [t.tenantId, t.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_gold_rates_tenant_purity',
      columns: [t.tenantId, t.purityId],
      foreignColumns: [purityMasters.tenantId, purityMasters.id],
    }).onDelete('restrict'),
    index('idx_gold_rates_lookup').on(t.tenantId, t.purityId, t.branchId, t.effectiveFrom),
    index('idx_gold_rates_date_status').on(t.tenantId, t.rateDate, t.status),
    check('chk_gold_rates_positive', sql`${t.ratePerGram} > 0`),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();

export const silverRates = pgTable(
  'silver_rates',
  {
    ...tenantOwnedColumns(),
    branchId: uuid('branch_id'),
    purityId: uuid('purity_id').notNull(),
    rateDate: date('rate_date').notNull(),
    effectiveFrom: timestamp('effective_from', { withTimezone: true }).defaultNow().notNull(),
    ratePerGram: numeric('rate_per_gram', { precision: 18, scale: 4 }).notNull(),
    status: rateStatusEnum('status').default('PENDING_APPROVAL').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: 'fk_silver_rates_tenant_branch',
      columns: [t.tenantId, t.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_silver_rates_tenant_purity',
      columns: [t.tenantId, t.purityId],
      foreignColumns: [purityMasters.tenantId, purityMasters.id],
    }).onDelete('restrict'),
    index('idx_silver_rates_lookup').on(t.tenantId, t.purityId, t.branchId, t.effectiveFrom),
    index('idx_silver_rates_date_status').on(t.tenantId, t.rateDate, t.status),
    check('chk_silver_rates_positive', sql`${t.ratePerGram} > 0`),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();

export const warehouses = pgTable(
  'warehouses',
  {
    ...branchScopedColumns(),
    code: varchar('code', { length: 32 }).notNull(),
    name: varchar('name', { length: 150 }).notNull(),
    warehouseType: warehouseTypeEnum('warehouse_type').default('MAIN_STORAGE').notNull(),
    isDefault: boolean('is_default').default(false).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    securityConfig: jsonb('security_config').$type<Record<string, unknown>>().default({}).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_warehouses_tenant_branch',
      columns: [t.tenantId, t.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('cascade'),
    uniqueIndex('uq_warehouses_tenant_branch_code').on(t.tenantId, t.branchId, t.code),
    unique('uq_warehouses_tenant_id_id').on(t.tenantId, t.id),
    uniqueIndex('uq_warehouses_default_per_branch')
      .on(t.tenantId, t.branchId)
      .where(sql`${t.isDefault} = true`),
    ...branchScopedIsolationPolicies(t.tenantId, t.branchId),
  ],
).enableRLS();

export const branchInventory = pgTable(
  'branch_inventory',
  {
    ...branchScopedColumns(),
    warehouseId: uuid('warehouse_id'),
    productId: uuid('product_id').notNull(),
    variantId: uuid('variant_id'),
    quantityOnHand: integer('quantity_on_hand').default(0).notNull(),
    quantityReserved: integer('quantity_reserved').default(0).notNull(),
    weightOnHand: numeric('weight_on_hand', { precision: 12, scale: 4 })
      .default('0.0000')
      .notNull(),
    weightReserved: numeric('weight_reserved', { precision: 12, scale: 4 })
      .default('0.0000')
      .notNull(),
    minStockLevel: integer('min_stock_level').default(0).notNull(),
    lastMovementAt: timestamp('last_movement_at', { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: 'fk_branch_inventory_tenant_branch',
      columns: [t.tenantId, t.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_branch_inventory_tenant_warehouse',
      columns: [t.tenantId, t.warehouseId],
      foreignColumns: [warehouses.tenantId, warehouses.id],
    }).onDelete('set null'),
    foreignKey({
      name: 'fk_branch_inventory_tenant_product',
      columns: [t.tenantId, t.productId],
      foreignColumns: [products.tenantId, products.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_branch_inventory_tenant_variant',
      columns: [t.tenantId, t.variantId],
      foreignColumns: [productVariants.tenantId, productVariants.id],
    }).onDelete('restrict'),
    uniqueIndex('uq_branch_inv_no_variant')
      .on(t.tenantId, t.branchId, t.productId)
      .where(sql`${t.variantId} IS NULL`),
    uniqueIndex('uq_branch_inv_with_variant')
      .on(t.tenantId, t.branchId, t.productId, t.variantId)
      .where(sql`${t.variantId} IS NOT NULL`),
    index('idx_branch_inventory_tenant_branch_created').on(t.tenantId, t.branchId, t.createdAt),
    index('idx_branch_inventory_tenant_product').on(t.tenantId, t.productId),
    check(
      'chk_branch_inventory_balances',
      sql`${t.quantityOnHand} >= 0 AND ${t.quantityReserved} >= 0 AND ${t.quantityReserved} <= ${t.quantityOnHand} AND ${t.weightOnHand} >= 0 AND ${t.weightReserved} >= 0 AND ${t.weightReserved} <= ${t.weightOnHand}`,
    ),
    ...branchScopedIsolationPolicies(t.tenantId, t.branchId),
  ],
).enableRLS();

export const inventoryMovements = pgTable(
  'inventory_movements',
  {
    ...branchScopedColumns(),
    warehouseId: uuid('warehouse_id'),
    productId: uuid('product_id').notNull(),
    variantId: uuid('variant_id'),
    movementType: inventoryMovementTypeEnum('movement_type').notNull(),
    quantityDelta: integer('quantity_delta').notNull(),
    weightDelta: numeric('weight_delta', { precision: 12, scale: 4 }).notNull(),
    balanceQuantityAfter: integer('balance_quantity_after').notNull(),
    balanceWeightAfter: numeric('balance_weight_after', { precision: 12, scale: 4 }).notNull(),
    referenceType: varchar('reference_type', { length: 64 }),
    referenceId: uuid('reference_id'),
    idempotencyKey: varchar('idempotency_key', { length: 128 }),
    notes: text('notes'),
    performedBy: uuid('performed_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
  },
  (t) => [
    foreignKey({
      name: 'fk_inv_movements_tenant_branch',
      columns: [t.tenantId, t.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_inv_movements_tenant_product',
      columns: [t.tenantId, t.productId],
      foreignColumns: [products.tenantId, products.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_inv_movements_tenant_variant',
      columns: [t.tenantId, t.variantId],
      foreignColumns: [productVariants.tenantId, productVariants.id],
    }).onDelete('restrict'),
    uniqueIndex('uq_inv_movements_tenant_idempotency')
      .on(t.tenantId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    index('idx_inv_movements_tenant_branch_created').on(t.tenantId, t.branchId, t.createdAt),
    index('idx_inv_movements_tenant_product_created').on(t.tenantId, t.productId, t.createdAt),
    ...branchScopedIsolationPolicies(t.tenantId, t.branchId),
  ],
).enableRLS();

export const stockTransfers = pgTable(
  'stock_transfers',
  {
    ...tenantOwnedColumns(),
    transferNumber: varchar('transfer_number', { length: 64 }).notNull(),
    fromBranchId: uuid('from_branch_id').notNull(),
    toBranchId: uuid('to_branch_id').notNull(),
    status: stockTransferStatusEnum('status').default('REQUESTED').notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 128 }),
    notes: text('notes'),
    requestedBy: uuid('requested_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    dispatchedBy: uuid('dispatched_by').references(() => users.id, { onDelete: 'set null' }),
    dispatchedAt: timestamp('dispatched_at', { withTimezone: true }),
    receivedBy: uuid('received_by').references(() => users.id, { onDelete: 'set null' }),
    receivedAt: timestamp('received_at', { withTimezone: true }),
    rejectedBy: uuid('rejected_by').references(() => users.id, { onDelete: 'set null' }),
    rejectedAt: timestamp('rejected_at', { withTimezone: true }),
    rejectionReason: text('rejection_reason'),
    cancelledBy: uuid('cancelled_by').references(() => users.id, { onDelete: 'set null' }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: 'fk_stock_transfers_from_branch',
      columns: [t.tenantId, t.fromBranchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_stock_transfers_to_branch',
      columns: [t.tenantId, t.toBranchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('restrict'),
    uniqueIndex('uq_stock_transfers_tenant_number').on(t.tenantId, t.transferNumber),
    unique('uq_stock_transfers_tenant_id_id').on(t.tenantId, t.id),
    uniqueIndex('uq_stock_transfers_tenant_idempotency')
      .on(t.tenantId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    index('idx_stock_transfers_tenant_status_created').on(t.tenantId, t.status, t.createdAt),
    check('chk_stock_transfers_distinct_branches', sql`${t.fromBranchId} <> ${t.toBranchId}`),
    pgPolicy('stock_transfers_branch_policy', {
      as: 'permissive',
      for: 'all',
      to: 'public',
      using: sql`(
        ${rlsIsSuperAdmin}
        OR (
          ${t.tenantId} = ${rlsCurrentTenantId}
          AND (
            ${rlsHasAllBranchAccess}
            OR EXISTS (
              SELECT 1 FROM user_branch_access uba
              WHERE uba.tenant_id = ${t.tenantId}
                AND uba.user_id = ${rlsCurrentUserId}
                AND uba.branch_id IN (${t.fromBranchId}, ${t.toBranchId})
            )
          )
        )
      )`,
      withCheck: sql`(
        ${rlsIsSuperAdmin}
        OR (
          ${t.tenantId} = ${rlsCurrentTenantId}
          AND (
            ${rlsHasAllBranchAccess}
            OR EXISTS (
              SELECT 1 FROM user_branch_access uba
              WHERE uba.tenant_id = ${t.tenantId}
                AND uba.user_id = ${rlsCurrentUserId}
                AND uba.branch_id IN (${t.fromBranchId}, ${t.toBranchId})
            )
          )
        )
      )`,
    }),
  ],
).enableRLS();

export const stockTransferItems = pgTable(
  'stock_transfer_items',
  {
    ...tenantOwnedColumns(),
    transferId: uuid('transfer_id').notNull(),
    productId: uuid('product_id').notNull(),
    variantId: uuid('variant_id'),
    barcodeId: uuid('barcode_id'),
    requestedQuantity: integer('requested_quantity').notNull(),
    dispatchedQuantity: integer('dispatched_quantity').default(0).notNull(),
    receivedQuantity: integer('received_quantity').default(0).notNull(),
    weightGrams: numeric('weight_grams', { precision: 12, scale: 4 }).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_stock_transfer_items_transfer',
      columns: [t.tenantId, t.transferId],
      foreignColumns: [stockTransfers.tenantId, stockTransfers.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_stock_transfer_items_product',
      columns: [t.tenantId, t.productId],
      foreignColumns: [products.tenantId, products.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_stock_transfer_items_variant',
      columns: [t.tenantId, t.variantId],
      foreignColumns: [productVariants.tenantId, productVariants.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_stock_transfer_items_barcode',
      columns: [t.tenantId, t.barcodeId],
      foreignColumns: [productBarcodes.tenantId, productBarcodes.id],
    }).onDelete('set null'),
    index('idx_stock_transfer_items_transfer').on(t.tenantId, t.transferId),
    check(
      'chk_stock_transfer_items_positive',
      sql`${t.requestedQuantity} > 0 AND ${t.dispatchedQuantity} >= 0 AND ${t.receivedQuantity} >= 0 AND ${t.weightGrams} >= 0`,
    ),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();

export const stockAdjustments = pgTable(
  'stock_adjustments',
  {
    ...branchScopedColumns(),
    adjustmentNumber: varchar('adjustment_number', { length: 64 }).notNull(),
    productId: uuid('product_id').notNull(),
    variantId: uuid('variant_id'),
    adjustmentType: stockAdjustmentTypeEnum('adjustment_type').notNull(),
    quantity: integer('quantity').notNull(),
    weightGrams: numeric('weight_grams', { precision: 12, scale: 4 }).notNull(),
    reason: text('reason').notNull(),
    status: stockAdjustmentStatusEnum('status').default('PENDING_APPROVAL').notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 128 }),
    requestedBy: uuid('requested_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    rejectionReason: text('rejection_reason'),
  },
  (t) => [
    foreignKey({
      name: 'fk_stock_adjustments_branch',
      columns: [t.tenantId, t.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_stock_adjustments_product',
      columns: [t.tenantId, t.productId],
      foreignColumns: [products.tenantId, products.id],
    }).onDelete('restrict'),
    uniqueIndex('uq_stock_adjustments_number').on(t.tenantId, t.adjustmentNumber),
    uniqueIndex('uq_stock_adjustments_idempotency')
      .on(t.tenantId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    index('idx_stock_adjustments_branch_status').on(t.tenantId, t.branchId, t.status),
    check('chk_stock_adjustments_positive', sql`${t.quantity} > 0 AND ${t.weightGrams} >= 0`),
    ...branchScopedIsolationPolicies(t.tenantId, t.branchId),
  ],
).enableRLS();

export const stockAudits = pgTable(
  'stock_audits',
  {
    ...branchScopedColumns(),
    auditNumber: varchar('audit_number', { length: 64 }).notNull(),
    warehouseId: uuid('warehouse_id'),
    status: stockAuditStatusEnum('status').default('IN_PROGRESS').notNull(),
    expectedTotalQty: integer('expected_total_qty').default(0).notNull(),
    countedTotalQty: integer('counted_total_qty').default(0).notNull(),
    varianceQty: integer('variance_qty').default(0).notNull(),
    expectedTotalWeight: numeric('expected_total_weight', { precision: 12, scale: 4 })
      .default('0.0000')
      .notNull(),
    countedTotalWeight: numeric('counted_total_weight', { precision: 12, scale: 4 })
      .default('0.0000')
      .notNull(),
    varianceWeight: numeric('variance_weight', { precision: 12, scale: 4 })
      .default('0.0000')
      .notNull(),
    itemsSummary: jsonb('items_summary')
      .$type<Array<Record<string, unknown>>>()
      .default([])
      .notNull(),
    conductedBy: uuid('conducted_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: 'fk_stock_audits_branch',
      columns: [t.tenantId, t.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_stock_audits_warehouse',
      columns: [t.tenantId, t.warehouseId],
      foreignColumns: [warehouses.tenantId, warehouses.id],
    }).onDelete('set null'),
    uniqueIndex('uq_stock_audits_number').on(t.tenantId, t.auditNumber),
    index('idx_stock_audits_branch_status').on(t.tenantId, t.branchId, t.status),
    ...branchScopedIsolationPolicies(t.tenantId, t.branchId),
  ],
).enableRLS();
