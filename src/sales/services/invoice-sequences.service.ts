import { Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import type { DrizzleTransaction } from '../../database/drizzle.types';
import { branches } from '../../database/schema/branches.schema';
import { invoiceSequences } from '../../database/schema/sales.schema';
import { tenantSettings } from '../../database/schema/tenants.schema';

export type SequenceDocumentType =
  'INVOICE' | 'ORDER' | 'QUOTATION' | 'RETURN' | 'EXCHANGE' | 'PAYMENT_RECEIPT' | 'REFUND';

const DOC_SUFFIX: Record<SequenceDocumentType, string> = {
  INVOICE: '',
  ORDER: '-ORD',
  QUOTATION: '-QTN',
  RETURN: '-RET',
  EXCHANGE: '-EXC',
  PAYMENT_RECEIPT: '-RCP',
  REFUND: '-RFD',
};

@Injectable()
export class InvoiceSequencesService {
  computeFinancialYear(dateStr: string, fiscalYearStartMonth = 4): string {
    const parsed = new Date(`${dateStr}T00:00:00Z`);
    const year = Number.isNaN(parsed.getTime())
      ? new Date().getUTCFullYear()
      : parsed.getUTCFullYear();
    const month = Number.isNaN(parsed.getTime())
      ? new Date().getUTCMonth() + 1
      : parsed.getUTCMonth() + 1;

    if (fiscalYearStartMonth <= 1) {
      return String(year);
    }

    const startYear = month >= fiscalYearStartMonth ? year : year - 1;
    const endYearShort = String((startYear + 1) % 100).padStart(2, '0');
    return `${startYear}-${endYearShort}`;
  }

  /**
   * Allocates a strictly unique, concurrency-safe sequential document number
   * inside the active PostgreSQL transaction using atomic UPSERT increment.
   */
  async allocateNextNumber(
    tx: DrizzleTransaction,
    input: {
      tenantId: string;
      branchId: string;
      documentType: SequenceDocumentType;
      documentDate: string;
    },
  ): Promise<{ documentNumber: string; financialYear: string; sequenceNumber: number }> {
    const [[branch], [settings]] = await Promise.all([
      tx
        .select({ invoicePrefix: branches.invoicePrefix })
        .from(branches)
        .where(and(eq(branches.tenantId, input.tenantId), eq(branches.id, input.branchId)))
        .limit(1),
      tx
        .select({ fiscalYearStartMonth: tenantSettings.fiscalYearStartMonth })
        .from(tenantSettings)
        .where(eq(tenantSettings.tenantId, input.tenantId))
        .limit(1),
    ]);

    if (!branch) {
      throw new NotFoundException('Branch not found in current tenant');
    }

    const financialYear = this.computeFinancialYear(
      input.documentDate,
      settings?.fiscalYearStartMonth ?? 4,
    );
    const prefix = `${branch.invoicePrefix}${DOC_SUFFIX[input.documentType]}`;

    const [seq] = await tx
      .insert(invoiceSequences)
      .values({
        tenantId: input.tenantId,
        branchId: input.branchId,
        documentType: input.documentType,
        financialYear,
        prefix,
        currentNumber: 1,
      })
      .onConflictDoUpdate({
        target: [
          invoiceSequences.tenantId,
          invoiceSequences.branchId,
          invoiceSequences.documentType,
          invoiceSequences.financialYear,
        ],
        set: {
          currentNumber: sql`${invoiceSequences.currentNumber} + 1`,
        },
      })
      .returning({
        currentNumber: invoiceSequences.currentNumber,
        prefix: invoiceSequences.prefix,
      });

    const seqNum = seq!.currentNumber;
    const padded = String(seqNum).padStart(6, '0');
    return {
      documentNumber: `${seq!.prefix}/${financialYear}/${padded}`,
      financialYear,
      sequenceNumber: seqNum,
    };
  }
}
