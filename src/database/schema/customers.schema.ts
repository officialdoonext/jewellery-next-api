import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { tenantOwnedColumns } from './base.columns';
import { branches } from './branches.schema';
import { customerAddressTypeEnum, customerDocumentTypeEnum, customerStatusEnum } from './enums';
import { tenantIsolationPolicies } from './rls.helpers';
import { tenants } from './tenants.schema';
import { users } from './users.schema';

export const customerGroups = pgTable(
  'customer_groups',
  {
    ...tenantOwnedColumns(),
    code: varchar('code', { length: 32 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    description: text('description'),
    defaultDiscountPercent: numeric('default_discount_percent', { precision: 8, scale: 4 })
      .default('0.0000')
      .notNull(),
    isActive: boolean('is_active').default(true).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_customer_groups_tenant',
      columns: [t.tenantId],
      foreignColumns: [tenants.id],
    }).onDelete('cascade'),
    uniqueIndex('uq_customer_groups_tenant_code').on(t.tenantId, t.code),
    unique('uq_customer_groups_tenant_id_id').on(t.tenantId, t.id),
    check(
      'chk_customer_groups_discount_range',
      sql`${t.defaultDiscountPercent} >= 0 AND ${t.defaultDiscountPercent} <= 100`,
    ),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();

export const customers = pgTable(
  'customers',
  {
    ...tenantOwnedColumns(),
    branchId: uuid('branch_id'),
    groupId: uuid('group_id'),
    customerCode: varchar('customer_code', { length: 48 }).notNull(),
    fullName: varchar('full_name', { length: 200 }).notNull(),
    mobileNumber: varchar('mobile_number', { length: 32 }).notNull(),
    email: varchar('email', { length: 255 }),
    dateOfBirth: date('date_of_birth'),
    addressLine1: varchar('address_line1', { length: 255 }),
    addressLine2: varchar('address_line2', { length: 255 }),
    city: varchar('city', { length: 100 }),
    state: varchar('state', { length: 100 }),
    postalCode: varchar('postal_code', { length: 20 }),
    country: varchar('country', { length: 2 }).default('IN').notNull(),
    gstin: varchar('gstin', { length: 20 }),
    kycReference: varchar('kyc_reference', { length: 64 }),
    notes: text('notes'),
    status: customerStatusEnum('status').default('ACTIVE').notNull(),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
  },
  (t) => [
    foreignKey({
      name: 'fk_customers_tenant',
      columns: [t.tenantId],
      foreignColumns: [tenants.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_customers_tenant_branch',
      columns: [t.tenantId, t.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('set null'),
    foreignKey({
      name: 'fk_customers_tenant_group',
      columns: [t.tenantId, t.groupId],
      foreignColumns: [customerGroups.tenantId, customerGroups.id],
    }).onDelete('set null'),
    uniqueIndex('uq_customers_tenant_code').on(t.tenantId, t.customerCode),
    uniqueIndex('uq_customers_tenant_mobile').on(t.tenantId, t.mobileNumber),
    unique('uq_customers_tenant_id_id').on(t.tenantId, t.id),
    index('idx_customers_tenant_status_created').on(t.tenantId, t.status, t.createdAt),
    index('idx_customers_tenant_name').on(t.tenantId, t.fullName),
    index('idx_customers_tenant_branch_created').on(t.tenantId, t.branchId, t.createdAt),
    check('chk_customers_country_len', sql`char_length(${t.country}) = 2`),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();

export const customerAddresses = pgTable(
  'customer_addresses',
  {
    ...tenantOwnedColumns(),
    customerId: uuid('customer_id').notNull(),
    addressType: customerAddressTypeEnum('address_type').default('BILLING').notNull(),
    addressLine1: varchar('address_line1', { length: 255 }).notNull(),
    addressLine2: varchar('address_line2', { length: 255 }),
    city: varchar('city', { length: 100 }).notNull(),
    state: varchar('state', { length: 100 }).notNull(),
    postalCode: varchar('postal_code', { length: 20 }).notNull(),
    country: varchar('country', { length: 2 }).default('IN').notNull(),
    isDefault: boolean('is_default').default(false).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_customer_addresses_tenant_customer',
      columns: [t.tenantId, t.customerId],
      foreignColumns: [customers.tenantId, customers.id],
    }).onDelete('cascade'),
    index('idx_customer_addresses_tenant_customer').on(t.tenantId, t.customerId),
    check('chk_customer_addresses_country_len', sql`char_length(${t.country}) = 2`),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();

export const customerDocuments = pgTable(
  'customer_documents',
  {
    ...tenantOwnedColumns(),
    customerId: uuid('customer_id').notNull(),
    documentType: customerDocumentTypeEnum('document_type').default('KYC_ID').notNull(),
    referenceNumberMasked: varchar('reference_number_masked', { length: 64 }),
    storageKey: varchar('storage_key', { length: 512 }).notNull(),
    contentType: varchar('content_type', { length: 64 }).notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    isVerified: boolean('is_verified').default(false).notNull(),
    verifiedByUserId: uuid('verified_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    uploadedByUserId: uuid('uploaded_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
  },
  (t) => [
    foreignKey({
      name: 'fk_customer_documents_tenant_customer',
      columns: [t.tenantId, t.customerId],
      foreignColumns: [customers.tenantId, customers.id],
    }).onDelete('cascade'),
    index('idx_customer_documents_tenant_customer').on(t.tenantId, t.customerId),
    check('chk_customer_documents_size_pos', sql`${t.sizeBytes} > 0`),
    ...tenantIsolationPolicies(t.tenantId),
  ],
).enableRLS();
