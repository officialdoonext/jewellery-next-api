import { relations } from 'drizzle-orm';
import {
  platformAdmins,
  platformUsageSnapshots,
  supportAccessGrants,
  supportTicketMessages,
  supportTickets,
} from './admin.schema';
import { auditLogs, employeeInvitations, loginHistory, userSessions } from './auth.schema';
import { branches } from './branches.schema';
import {
  customerAddresses,
  customerDocuments,
  customerGroups,
  customers,
} from './customers.schema';
import {
  branchInventory,
  goldRates,
  inventoryMovements,
  silverRates,
  stockAdjustments,
  stockAudits,
  stockTransferItems,
  stockTransfers,
  warehouses,
} from './inventory.schema';
import {
  metalTypes,
  productBarcodes,
  productCategories,
  productImages,
  products,
  productVariants,
  purityMasters,
} from './products.schema';
import {
  exchanges,
  invoiceItems,
  invoicePayments,
  invoices,
  orderItems,
  orders,
  paymentTransactions,
  quotationItems,
  quotations,
  refunds,
  salesReturnItems,
  salesReturns,
} from './sales.schema';
import {
  permissions,
  rolePermissions,
  roles,
  tenantMemberships,
  userBranchAccess,
} from './rbac.schema';
import {
  subscriptionFeatures,
  subscriptionInvoices,
  subscriptionPayments,
  subscriptionPlans,
  subscriptions,
} from './subscriptions.schema';
import { tenantProfiles, tenants, tenantSettings } from './tenants.schema';
import { users } from './users.schema';

export const tenantsRelations = relations(tenants, ({ one, many }) => ({
  profile: one(tenantProfiles, {
    fields: [tenants.id],
    references: [tenantProfiles.tenantId],
  }),
  settings: one(tenantSettings, {
    fields: [tenants.id],
    references: [tenantSettings.tenantId],
  }),
  branches: many(branches),
  memberships: many(tenantMemberships),
  subscriptions: many(subscriptions),
  roles: many(roles),
}));

export const tenantProfilesRelations = relations(tenantProfiles, ({ one }) => ({
  tenant: one(tenants, {
    fields: [tenantProfiles.tenantId],
    references: [tenants.id],
  }),
}));

export const tenantSettingsRelations = relations(tenantSettings, ({ one }) => ({
  tenant: one(tenants, {
    fields: [tenantSettings.tenantId],
    references: [tenants.id],
  }),
}));

export const branchesRelations = relations(branches, ({ one, many }) => ({
  tenant: one(tenants, {
    fields: [branches.tenantId],
    references: [tenants.id],
  }),
  userAccess: many(userBranchAccess),
}));

export const usersRelations = relations(users, ({ many }) => ({
  memberships: many(tenantMemberships),
  branchAccess: many(userBranchAccess),
}));

export const rolesRelations = relations(roles, ({ one, many }) => ({
  tenant: one(tenants, {
    fields: [roles.tenantId],
    references: [tenants.id],
  }),
  rolePermissions: many(rolePermissions),
  memberships: many(tenantMemberships),
}));

export const permissionsRelations = relations(permissions, ({ many }) => ({
  rolePermissions: many(rolePermissions),
}));

export const rolePermissionsRelations = relations(rolePermissions, ({ one }) => ({
  role: one(roles, {
    fields: [rolePermissions.roleId],
    references: [roles.id],
  }),
  permission: one(permissions, {
    fields: [rolePermissions.permissionId],
    references: [permissions.id],
  }),
}));

export const tenantMembershipsRelations = relations(tenantMemberships, ({ one, many }) => ({
  tenant: one(tenants, {
    fields: [tenantMemberships.tenantId],
    references: [tenants.id],
  }),
  user: one(users, {
    fields: [tenantMemberships.userId],
    references: [users.id],
  }),
  role: one(roles, {
    fields: [tenantMemberships.roleId],
    references: [roles.id],
  }),
  branchAccess: many(userBranchAccess),
}));

export const userBranchAccessRelations = relations(userBranchAccess, ({ one }) => ({
  membership: one(tenantMemberships, {
    fields: [userBranchAccess.membershipId],
    references: [tenantMemberships.id],
  }),
  user: one(users, {
    fields: [userBranchAccess.userId],
    references: [users.id],
  }),
  branch: one(branches, {
    fields: [userBranchAccess.branchId],
    references: [branches.id],
  }),
}));

export const subscriptionPlansRelations = relations(subscriptionPlans, ({ many }) => ({
  features: many(subscriptionFeatures),
  subscriptions: many(subscriptions),
}));

export const subscriptionFeaturesRelations = relations(subscriptionFeatures, ({ one }) => ({
  plan: one(subscriptionPlans, {
    fields: [subscriptionFeatures.planId],
    references: [subscriptionPlans.id],
  }),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one, many }) => ({
  tenant: one(tenants, {
    fields: [subscriptions.tenantId],
    references: [tenants.id],
  }),
  plan: one(subscriptionPlans, {
    fields: [subscriptions.planId],
    references: [subscriptionPlans.id],
  }),
  payments: many(subscriptionPayments),
}));

export const subscriptionPaymentsRelations = relations(subscriptionPayments, ({ one }) => ({
  subscription: one(subscriptions, {
    fields: [subscriptionPayments.subscriptionId],
    references: [subscriptions.id],
  }),
}));

export const userSessionsRelations = relations(userSessions, ({ one }) => ({
  user: one(users, {
    fields: [userSessions.userId],
    references: [users.id],
  }),
}));

export const loginHistoryRelations = relations(loginHistory, ({ one }) => ({
  user: one(users, {
    fields: [loginHistory.userId],
    references: [users.id],
  }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  tenant: one(tenants, {
    fields: [auditLogs.tenantId],
    references: [tenants.id],
  }),
  actor: one(users, {
    fields: [auditLogs.actorUserId],
    references: [users.id],
  }),
}));

export const employeeInvitationsRelations = relations(employeeInvitations, ({ one }) => ({
  tenant: one(tenants, {
    fields: [employeeInvitations.tenantId],
    references: [tenants.id],
  }),
  role: one(roles, {
    fields: [employeeInvitations.roleId],
    references: [roles.id],
  }),
}));

export const subscriptionInvoicesRelations = relations(subscriptionInvoices, ({ one, many }) => ({
  subscription: one(subscriptions, {
    fields: [subscriptionInvoices.subscriptionId],
    references: [subscriptions.id],
  }),
  payments: many(subscriptionPayments),
}));

export const platformAdminsRelations = relations(platformAdmins, ({ one }) => ({
  user: one(users, {
    fields: [platformAdmins.userId],
    references: [users.id],
  }),
  role: one(roles, {
    fields: [platformAdmins.roleId],
    references: [roles.id],
  }),
}));

export const supportTicketsRelations = relations(supportTickets, ({ one, many }) => ({
  tenant: one(tenants, {
    fields: [supportTickets.tenantId],
    references: [tenants.id],
  }),
  messages: many(supportTicketMessages),
  accessGrants: many(supportAccessGrants),
}));

export const supportTicketMessagesRelations = relations(supportTicketMessages, ({ one }) => ({
  ticket: one(supportTickets, {
    fields: [supportTicketMessages.ticketId],
    references: [supportTickets.id],
  }),
}));

export const platformUsageSnapshotsRelations = relations(platformUsageSnapshots, ({ one }) => ({
  tenant: one(tenants, {
    fields: [platformUsageSnapshots.tenantId],
    references: [tenants.id],
  }),
}));

export const metalTypesRelations = relations(metalTypes, ({ many }) => ({
  purities: many(purityMasters),
  products: many(products),
}));

export const purityMastersRelations = relations(purityMasters, ({ one, many }) => ({
  metalType: one(metalTypes, {
    fields: [purityMasters.metalTypeId],
    references: [metalTypes.id],
  }),
  goldRates: many(goldRates),
  silverRates: many(silverRates),
}));

export const productCategoriesRelations = relations(productCategories, ({ one, many }) => ({
  parent: one(productCategories, {
    fields: [productCategories.parentId],
    references: [productCategories.id],
  }),
  products: many(products),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  category: one(productCategories, {
    fields: [products.categoryId],
    references: [productCategories.id],
  }),
  metalType: one(metalTypes, {
    fields: [products.metalTypeId],
    references: [metalTypes.id],
  }),
  purity: one(purityMasters, {
    fields: [products.purityId],
    references: [purityMasters.id],
  }),
  variants: many(productVariants),
  images: many(productImages),
  barcodes: many(productBarcodes),
  inventory: many(branchInventory),
}));

export const stockTransfersRelations = relations(stockTransfers, ({ many }) => ({
  items: many(stockTransferItems),
}));

export const stockTransferItemsRelations = relations(stockTransferItems, ({ one }) => ({
  transfer: one(stockTransfers, {
    fields: [stockTransferItems.transferId],
    references: [stockTransfers.id],
  }),
  product: one(products, {
    fields: [stockTransferItems.productId],
    references: [products.id],
  }),
}));

export const branchInventoryRelations = relations(branchInventory, ({ one }) => ({
  product: one(products, {
    fields: [branchInventory.productId],
    references: [products.id],
  }),
  warehouse: one(warehouses, {
    fields: [branchInventory.warehouseId],
    references: [warehouses.id],
  }),
}));

export const inventoryMovementsRelations = relations(inventoryMovements, ({ one }) => ({
  product: one(products, {
    fields: [inventoryMovements.productId],
    references: [products.id],
  }),
}));

export const stockAdjustmentsRelations = relations(stockAdjustments, ({ one }) => ({
  product: one(products, {
    fields: [stockAdjustments.productId],
    references: [products.id],
  }),
}));

export const stockAuditsRelations = relations(stockAudits, ({ one }) => ({
  warehouse: one(warehouses, {
    fields: [stockAudits.warehouseId],
    references: [warehouses.id],
  }),
}));

export const customerGroupsRelations = relations(customerGroups, ({ many }) => ({
  customers: many(customers),
}));

export const customersRelations = relations(customers, ({ one, many }) => ({
  group: one(customerGroups, {
    fields: [customers.groupId],
    references: [customerGroups.id],
  }),
  addresses: many(customerAddresses),
  documents: many(customerDocuments),
  invoices: many(invoices),
  orders: many(orders),
  quotations: many(quotations),
}));

export const customerAddressesRelations = relations(customerAddresses, ({ one }) => ({
  customer: one(customers, {
    fields: [customerAddresses.customerId],
    references: [customers.id],
  }),
}));

export const customerDocumentsRelations = relations(customerDocuments, ({ one }) => ({
  customer: one(customers, {
    fields: [customerDocuments.customerId],
    references: [customers.id],
  }),
}));

export const quotationsRelations = relations(quotations, ({ one, many }) => ({
  customer: one(customers, {
    fields: [quotations.customerId],
    references: [customers.id],
  }),
  items: many(quotationItems),
}));

export const quotationItemsRelations = relations(quotationItems, ({ one }) => ({
  quotation: one(quotations, {
    fields: [quotationItems.quotationId],
    references: [quotations.id],
  }),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  customer: one(customers, {
    fields: [orders.customerId],
    references: [customers.id],
  }),
  items: many(orderItems),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
}));

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  customer: one(customers, {
    fields: [invoices.customerId],
    references: [customers.id],
  }),
  items: many(invoiceItems),
  payments: many(invoicePayments),
}));

export const invoiceItemsRelations = relations(invoiceItems, ({ one }) => ({
  invoice: one(invoices, {
    fields: [invoiceItems.invoiceId],
    references: [invoices.id],
  }),
  product: one(products, {
    fields: [invoiceItems.productId],
    references: [products.id],
  }),
}));

export const invoicePaymentsRelations = relations(invoicePayments, ({ one, many }) => ({
  invoice: one(invoices, {
    fields: [invoicePayments.invoiceId],
    references: [invoices.id],
  }),
  transactions: many(paymentTransactions),
}));

export const paymentTransactionsRelations = relations(paymentTransactions, ({ one }) => ({
  invoicePayment: one(invoicePayments, {
    fields: [paymentTransactions.invoicePaymentId],
    references: [invoicePayments.id],
  }),
}));

export const salesReturnsRelations = relations(salesReturns, ({ one, many }) => ({
  customer: one(customers, {
    fields: [salesReturns.customerId],
    references: [customers.id],
  }),
  originalInvoice: one(invoices, {
    fields: [salesReturns.originalInvoiceId],
    references: [invoices.id],
  }),
  items: many(salesReturnItems),
}));

export const salesReturnItemsRelations = relations(salesReturnItems, ({ one }) => ({
  salesReturn: one(salesReturns, {
    fields: [salesReturnItems.salesReturnId],
    references: [salesReturns.id],
  }),
}));

export const exchangesRelations = relations(exchanges, ({ one }) => ({
  salesReturn: one(salesReturns, {
    fields: [exchanges.salesReturnId],
    references: [salesReturns.id],
  }),
  replacementInvoice: one(invoices, {
    fields: [exchanges.replacementInvoiceId],
    references: [invoices.id],
  }),
}));

export const refundsRelations = relations(refunds, ({ one }) => ({
  customer: one(customers, {
    fields: [refunds.customerId],
    references: [customers.id],
  }),
  invoice: one(invoices, {
    fields: [refunds.invoiceId],
    references: [invoices.id],
  }),
}));
