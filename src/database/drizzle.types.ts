import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from './schema';

export type DrizzleDatabase = NodePgDatabase<typeof schema>;

export type DrizzleTransaction = Parameters<Parameters<DrizzleDatabase['transaction']>[0]>[0];

export interface TenantDbContext {
  tenantId: string;
  userId: string;
  branchId?: string;
  hasAllBranchAccess?: boolean;
}

export interface VerifiedTenantAccess {
  userId: string;
  tenantId: string;
  tenantStatus: string;
  membershipId: string;
  roleId: string;
  roleCode: string;
  hasAllBranchAccess: boolean;
  authorizedBranchIds: string[];
  activeBranchId?: string;
}
