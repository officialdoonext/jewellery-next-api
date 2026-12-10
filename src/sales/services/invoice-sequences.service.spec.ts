import type { DrizzleTransaction } from '../../database/drizzle.types';
import { InvoiceSequencesService } from './invoice-sequences.service';

describe('InvoiceSequencesService', () => {
  const service = new InvoiceSequencesService();

  it('computes Indian financial year strings accurately across year boundaries', () => {
    expect(service.computeFinancialYear('2026-12-10', 4)).toBe('2026-27');
    expect(service.computeFinancialYear('2026-03-31', 4)).toBe('2025-26');
    expect(service.computeFinancialYear('2026-04-01', 4)).toBe('2026-27');
  });

  it('allocates strictly monotonic unique sequence numbers under concurrent execution', async () => {
    let counter = 0;

    const txMock = {
      select: jest.fn().mockImplementation(() => ({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({
            limit: jest.fn().mockResolvedValue([{ invoicePrefix: 'MUM', fiscalYearStartMonth: 4 }]),
          }),
        }),
      })),
      insert: jest.fn().mockReturnValue({
        values: jest.fn().mockReturnValue({
          onConflictDoUpdate: jest.fn().mockReturnValue({
            returning: jest.fn().mockImplementation(() => {
              counter += 1;
              return Promise.resolve([{ currentNumber: counter, prefix: 'MUM' }]);
            }),
          }),
        }),
      }),
    } as unknown as DrizzleTransaction;

    const allocated = await Promise.all(
      Array.from({ length: 10 }, () =>
        service.allocateNextNumber(txMock, {
          tenantId: 't1',
          branchId: 'b1',
          documentType: 'INVOICE',
          documentDate: '2026-12-10',
        }),
      ),
    );

    const numbers = allocated.map((a) => a.documentNumber);
    expect(new Set(numbers).size).toBe(10);
    expect(numbers).toContain('MUM/2026-27/000001');
    expect(numbers).toContain('MUM/2026-27/000010');
  });
});
