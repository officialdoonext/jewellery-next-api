import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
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
import {
  barcodeFormatEnum,
  barcodeStatusEnum,
  categoryStatusEnum,
  makingChargeTypeEnum,
  pricingMethodEnum,
  productStatusEnum,
} from './enums';
import { tenantIsolationPolicies } from './rls.helpers';
import { tenants } from './tenants.schema';
import { users } from './users.schema';

export const metalTypes = pgTable(
  'metal_types',
  {
    ...tenantOwnedColumns(),
    code: varchar('code', { length: 32 }).notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    symbol: varchar('symbol', { length: 16 }),
    isActive: boolean('is_active').default(true).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_metal_types_tenant',
      columns: [t.tenantId],
      foreignColumns: [tenants.id],
    }).onDelete('cascade'),
    uniqueIndex('uq_metal_types_tenant_code').on(t.tenantId, t.code),
    unique('uq_metal_types_tenant_id_id').on(t.tenantId, t.id),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();

export const purityMasters = pgTable(
  'purity_masters',
  {
    ...tenantOwnedColumns(),
    metalTypeId: uuid('metal_type_id').notNull(),
    code: varchar('code', { length: 32 }).notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    karat: numeric('karat', { precision: 6, scale: 2 }),
    finenessPercent: numeric('fineness_percent', { precision: 8, scale: 4 }).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_purity_masters_tenant_metal',
      columns: [t.tenantId, t.metalTypeId],
      foreignColumns: [metalTypes.tenantId, metalTypes.id],
    }).onDelete('restrict'),
    uniqueIndex('uq_purity_masters_tenant_metal_code').on(t.tenantId, t.metalTypeId, t.code),
    unique('uq_purity_masters_tenant_id_id').on(t.tenantId, t.id),
    check(
      'chk_purity_fineness_range',
      sql`${t.finenessPercent} > 0 AND ${t.finenessPercent} <= 100`,
    ),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();

export const productCategories = pgTable(
  'product_categories',
  {
    ...tenantOwnedColumns(),
    parentId: uuid('parent_id'),
    code: varchar('code', { length: 64 }).notNull(),
    name: varchar('name', { length: 150 }).notNull(),
    description: text('description'),
    hsnCode: varchar('hsn_code', { length: 16 }),
    defaultGstRate: numeric('default_gst_rate', { precision: 8, scale: 4 })
      .default('3.0000')
      .notNull(),
    status: categoryStatusEnum('status').default('ACTIVE').notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: 'fk_product_categories_tenant',
      columns: [t.tenantId],
      foreignColumns: [tenants.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_product_categories_parent',
      columns: [t.tenantId, t.parentId],
      foreignColumns: [t.tenantId, t.id],
    }).onDelete('set null'),
    uniqueIndex('uq_product_categories_tenant_code').on(t.tenantId, t.code),
    unique('uq_product_categories_tenant_id_id').on(t.tenantId, t.id),
    index('idx_product_categories_tenant_parent_status').on(t.tenantId, t.parentId, t.status),
    check('chk_product_categories_gst_non_neg', sql`${t.defaultGstRate} >= 0`),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();

export const products = pgTable(
  'products',
  {
    ...tenantOwnedColumns(),
    categoryId: uuid('category_id').notNull(),
    metalTypeId: uuid('metal_type_id').notNull(),
    purityId: uuid('purity_id').notNull(),
    name: varchar('name', { length: 200 }).notNull(),
    productCode: varchar('product_code', { length: 64 }).notNull(),
    sku: varchar('sku', { length: 64 }).notNull(),
    primaryBarcode: varchar('primary_barcode', { length: 64 }),
    pricingMethod: pricingMethodEnum('pricing_method').default('WEIGHT_BASED').notNull(),
    makingChargeType: makingChargeTypeEnum('making_charge_type').default('PERCENTAGE').notNull(),
    makingCharges: numeric('making_charges', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    wastagePercent: numeric('wastage_percent', { precision: 8, scale: 4 })
      .default('0.0000')
      .notNull(),
    grossWeight: numeric('gross_weight', { precision: 12, scale: 4 }).default('0.0000').notNull(),
    stoneWeight: numeric('stone_weight', { precision: 12, scale: 4 }).default('0.0000').notNull(),
    netWeight: numeric('net_weight', { precision: 12, scale: 4 }).default('0.0000').notNull(),
    stoneDetails: jsonb('stone_details').$type<Record<string, unknown>>().default({}).notNull(),
    hsnCode: varchar('hsn_code', { length: 16 }).default('7113').notNull(),
    gstRate: numeric('gst_rate', { precision: 8, scale: 4 }).default('3.0000').notNull(),
    supplierId: uuid('supplier_id'),
    supplierName: varchar('supplier_name', { length: 150 }),
    purchaseCost: numeric('purchase_cost', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    sellingPrice: numeric('selling_price', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    isSerialized: boolean('is_serialized').default(false).notNull(),
    reorderLevel: integer('reorder_level').default(0).notNull(),
    status: productStatusEnum('status').default('ACTIVE').notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: 'fk_products_tenant_category',
      columns: [t.tenantId, t.categoryId],
      foreignColumns: [productCategories.tenantId, productCategories.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_products_tenant_metal',
      columns: [t.tenantId, t.metalTypeId],
      foreignColumns: [metalTypes.tenantId, metalTypes.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_products_tenant_purity',
      columns: [t.tenantId, t.purityId],
      foreignColumns: [purityMasters.tenantId, purityMasters.id],
    }).onDelete('restrict'),
    uniqueIndex('uq_products_tenant_code').on(t.tenantId, t.productCode),
    uniqueIndex('uq_products_tenant_sku').on(t.tenantId, t.sku),
    unique('uq_products_tenant_id_id').on(t.tenantId, t.id),
    index('idx_products_tenant_cat_status').on(t.tenantId, t.categoryId, t.status),
    index('idx_products_tenant_metal_purity').on(t.tenantId, t.metalTypeId, t.purityId),
    index('idx_products_tenant_status_created').on(t.tenantId, t.status, t.createdAt),
    check(
      'chk_products_weights',
      sql`${t.grossWeight} >= 0 AND ${t.stoneWeight} >= 0 AND ${t.netWeight} >= 0 AND ${t.stoneWeight} <= ${t.grossWeight}`,
    ),
    check(
      'chk_products_financials',
      sql`${t.makingCharges} >= 0 AND ${t.wastagePercent} >= 0 AND ${t.gstRate} >= 0 AND ${t.purchaseCost} >= 0 AND ${t.sellingPrice} >= 0`,
    ),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();

export const productVariants = pgTable(
  'product_variants',
  {
    ...tenantOwnedColumns(),
    productId: uuid('product_id').notNull(),
    variantCode: varchar('variant_code', { length: 64 }).notNull(),
    sku: varchar('sku', { length: 64 }).notNull(),
    size: varchar('size', { length: 32 }),
    length: varchar('length', { length: 32 }),
    finish: varchar('finish', { length: 64 }),
    grossWeight: numeric('gross_weight', { precision: 12, scale: 4 }).default('0.0000').notNull(),
    stoneWeight: numeric('stone_weight', { precision: 12, scale: 4 }).default('0.0000').notNull(),
    netWeight: numeric('net_weight', { precision: 12, scale: 4 }).default('0.0000').notNull(),
    makingCharges: numeric('making_charges', { precision: 18, scale: 4 })
      .default('0.0000')
      .notNull(),
    sellingPrice: numeric('selling_price', { precision: 18, scale: 4 }).default('0.0000').notNull(),
    isActive: boolean('is_active').default(true).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_product_variants_tenant_product',
      columns: [t.tenantId, t.productId],
      foreignColumns: [products.tenantId, products.id],
    }).onDelete('cascade'),
    uniqueIndex('uq_product_variants_tenant_sku').on(t.tenantId, t.sku),
    unique('uq_product_variants_tenant_id_id').on(t.tenantId, t.id),
    index('idx_product_variants_tenant_product').on(t.tenantId, t.productId),
    check(
      'chk_product_variants_weights',
      sql`${t.grossWeight} >= 0 AND ${t.stoneWeight} >= 0 AND ${t.netWeight} >= 0 AND ${t.stoneWeight} <= ${t.grossWeight}`,
    ),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();

export const productImages = pgTable(
  'product_images',
  {
    ...tenantOwnedColumns(),
    productId: uuid('product_id').notNull(),
    storageKey: varchar('storage_key', { length: 512 }).notNull(),
    contentType: varchar('content_type', { length: 64 }).notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    isPrimary: boolean('is_primary').default(false).notNull(),
    sortOrder: integer('sort_order').default(0).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_product_images_tenant_product',
      columns: [t.tenantId, t.productId],
      foreignColumns: [products.tenantId, products.id],
    }).onDelete('cascade'),
    index('idx_product_images_tenant_product').on(t.tenantId, t.productId, t.sortOrder),
    check('chk_product_images_size_pos', sql`${t.sizeBytes} > 0`),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();

export const productBarcodes = pgTable(
  'product_barcodes',
  {
    ...tenantOwnedColumns(),
    productId: uuid('product_id').notNull(),
    variantId: uuid('variant_id'),
    branchId: uuid('branch_id'),
    barcode: varchar('barcode', { length: 64 }).notNull(),
    barcodeFormat: barcodeFormatEnum('barcode_format').default('CODE128').notNull(),
    status: barcodeStatusEnum('status').default('ACTIVE').notNull(),
    replacedByBarcodeId: uuid('replaced_by_barcode_id'),
    replacementReason: text('replacement_reason'),
    replacedAt: timestamp('replaced_at', { withTimezone: true }),
    replacedByUserId: uuid('replaced_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    assignedByUserId: uuid('assigned_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    printPayload: jsonb('print_payload').$type<Record<string, unknown>>().default({}).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_product_barcodes_tenant_product',
      columns: [t.tenantId, t.productId],
      foreignColumns: [products.tenantId, products.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_product_barcodes_tenant_variant',
      columns: [t.tenantId, t.variantId],
      foreignColumns: [productVariants.tenantId, productVariants.id],
    }).onDelete('set null'),
    foreignKey({
      name: 'fk_product_barcodes_tenant_branch',
      columns: [t.tenantId, t.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('set null'),
    // Primary exact-match index designed for millions of barcode records per tenant
    uniqueIndex('uq_product_barcodes_tenant_barcode').on(t.tenantId, t.barcode),
    unique('uq_product_barcodes_tenant_id_id').on(t.tenantId, t.id),
    index('idx_product_barcodes_tenant_product_status').on(t.tenantId, t.productId, t.status),
    index('idx_product_barcodes_tenant_branch_status').on(t.tenantId, t.branchId, t.status),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();
