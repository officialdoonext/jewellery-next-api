import { relations } from 'drizzle-orm';
import { auditLogs, employeeInvitations, loginHistory, userSessions } from './auth.schema';
import { branches } from './branches.schema';
import {
  permissions,
  rolePermissions,
  roles,
  tenantMemberships,
  userBranchAccess,
} from './rbac.schema';
import {
  subscriptionFeatures,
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
