import type { AppConfigService } from '../config/app-config.service';
import { DatabaseService } from './database.service';

describe('DatabaseService', () => {
  const mockConfig = {
    database: {
      url: 'postgresql://gamanext_app:pass@localhost:5432/gamanext_erp_test',
      poolMin: 1,
      poolMax: 2,
      idleTimeoutMs: 5000,
      connectionTimeoutMs: 5000,
      ssl: false,
      logQueries: false,
    },
  } as unknown as AppConfigService;

  let service: DatabaseService;

  beforeEach(() => {
    service = new DatabaseService(mockConfig);
  });

  afterEach(async () => {
    await service.onModuleDestroy();
  });

  it('rejects non-UUID tenantId in withTenantContext before opening a transaction', async () => {
    await expect(
      service.withTenantContext(
        { tenantId: 'not-a-uuid', userId: '11111111-1111-4111-8111-111111111111' },
        () => Promise.resolve('ok'),
      ),
    ).rejects.toThrow(/Invalid tenantId UUID/);
  });

  it('sets transaction-local RLS GUC variables inside a transaction', async () => {
    const executeMock = jest.fn().mockResolvedValue(undefined);
    const txSpy = jest
      .spyOn(service.db, 'transaction')
      .mockImplementation((cb: (tx: never) => Promise<unknown>) => {
        return cb({ execute: executeMock } as never);
      });

    const result = await service.withTenantContext(
      {
        tenantId: '11111111-1111-4111-8111-111111111111',
        userId: '22222222-2222-4222-8222-222222222222',
        branchId: '33333333-3333-4333-8333-333333333333',
      },
      () => Promise.resolve('isolated-ok'),
    );

    expect(result).toBe('isolated-ok');
    expect(txSpy).toHaveBeenCalledTimes(1);
    expect(executeMock).toHaveBeenCalledTimes(1);
  });

  it('sets transaction-local auth bootstrap context without tenantId', async () => {
    const executeMock = jest.fn().mockResolvedValue(undefined);
    const txSpy = jest
      .spyOn(service.db, 'transaction')
      .mockImplementation((cb: (tx: never) => Promise<unknown>) => {
        return cb({ execute: executeMock } as never);
      });

    const result = await service.withAuthBootstrapContext(
      '22222222-2222-4222-8222-222222222222',
      () => Promise.resolve('bootstrap-ok'),
    );

    expect(result).toBe('bootstrap-ok');
    expect(txSpy).toHaveBeenCalledTimes(1);
    expect(executeMock).toHaveBeenCalledTimes(1);
  });
});
