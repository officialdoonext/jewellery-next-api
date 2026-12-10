import { Injectable } from '@nestjs/common';
import type { DrizzleTransaction } from '../database/drizzle.types';
import { AuditLogsRepository, type RecordAuditLogInput } from './audit-logs.repository';

@Injectable()
export class AuditLogsService {
  constructor(private readonly auditLogsRepository: AuditLogsRepository) {}

  async record(input: RecordAuditLogInput, tx?: DrizzleTransaction): Promise<void> {
    await this.auditLogsRepository.insert(input, tx);
  }
}
