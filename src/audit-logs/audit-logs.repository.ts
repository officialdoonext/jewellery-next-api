import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { DrizzleTransaction } from '../database/drizzle.types';
import { auditLogs } from '../database/schema/auth.schema';

export interface RecordAuditLogInput {
  tenantId?: string | null;
  branchId?: string | null;
  actorUserId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditLogsRepository {
  constructor(private readonly database: DatabaseService) {}

  async insert(input: RecordAuditLogInput, tx?: DrizzleTransaction): Promise<void> {
    const values = {
      tenantId: input.tenantId ?? null,
      branchId: input.branchId ?? null,
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
      requestId: input.requestId ?? null,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
      metadata: input.metadata ?? {},
    };

    if (tx) {
      await tx.insert(auditLogs).values(values);
      return;
    }

    if (input.tenantId && input.actorUserId) {
      await this.database.withTenantContext(
        { tenantId: input.tenantId, userId: input.actorUserId },
        async (scopedTx) => {
          await scopedTx.insert(auditLogs).values(values);
        },
      );
      return;
    }

    if (input.actorUserId) {
      await this.database.withAuthBootstrapContext(input.actorUserId, async (scopedTx) => {
        await scopedTx.insert(auditLogs).values(values);
      });
      return;
    }

    await this.database.db.insert(auditLogs).values(values);
  }
}
