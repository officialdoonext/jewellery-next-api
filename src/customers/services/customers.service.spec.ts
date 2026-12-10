import type { AuditLogsService } from '../../audit-logs/audit-logs.service';
import type { TenantRequestContext } from '../../auth/auth.types';
import type { DatabaseService } from '../../database/database.service';
import type { StoragePort } from '../../storage/storage.port';
import type { CustomersRepository } from '../repositories/customers.repository';
import { CustomersService } from './customers.service';

describe('CustomersService', () => {
  const ctx: TenantRequestContext = {
    userId: '11111111-1111-4111-8111-111111111111',
    tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    tenantStatus: 'ACTIVE',
    membershipId: 'mmmmmmmm-mmmm-4mmm-8mmm-mmmmmmmmmmmm',
    roleId: 'rrrrrrrr-rrrr-4rrr-8rrr-rrrrrrrrrrrr',
    roleCode: 'SALESPERSON',
    hasAllBranchAccess: true,
    authorizedBranchIds: [],
    permissions: ['customers:view', 'customers:create', 'customers:edit'],
  };

  it('computes decimal-safe customer ledger totals and outstanding balance', async () => {
    const repo = {
      getCustomerLedgerData: jest.fn().mockResolvedValue({
        customer: { id: 'cust-1', customerCode: 'CUST-01', fullName: 'Asha Devi' },
        invoices: [
          {
            invoiceNumber: 'INV/2026-27/000001',
            status: 'CONFIRMED',
            grandTotal: '50000.0000',
            createdAt: new Date('2026-12-01T10:00:00Z'),
          },
          {
            invoiceNumber: 'DRAFT-001',
            status: 'DRAFT',
            grandTotal: '9999.0000',
            createdAt: new Date('2026-12-02T10:00:00Z'),
          },
        ],
        paymentTransactions: [
          {
            id: 'pt-1',
            transactionType: 'PAYMENT',
            status: 'VERIFIED',
            amount: '30000.0000',
            externalReference: 'UPI-123',
            createdAt: new Date('2026-12-01T10:05:00Z'),
          },
          {
            id: 'pt-2',
            transactionType: 'REFUND',
            status: 'VERIFIED',
            amount: '2000.0000',
            externalReference: 'RFD-1',
            createdAt: new Date('2026-12-03T10:00:00Z'),
          },
        ],
        salesReturns: [{ id: 'ret-1' }],
        refunds: [{ id: 'rfd-1' }],
      }),
    } as unknown as CustomersRepository;

    const service = new CustomersService(
      repo,
      {} as unknown as DatabaseService,
      {} as unknown as AuditLogsService,
      {} as unknown as StoragePort,
    );

    const ledger = await service.getCustomerLedger(ctx, 'cust-1');
    expect(ledger.summary.totalBilled).toBe('50000.00');
    expect(ledger.summary.totalPaid).toBe('30000.00');
    expect(ledger.summary.totalRefunded).toBe('2000.00');
    // Net collected = 28000 -> Outstanding = 50000 - 28000 = 22000.00
    expect(ledger.summary.outstandingBalance).toBe('22000.00');
  });
});
