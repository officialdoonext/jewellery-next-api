import { randomBytes } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import type { TenantRequestContext } from '../../auth/auth.types';
import { buildPaginationMeta } from '../../common/dto/pagination.dto';
import { MoneyMath } from '../../common/utils/decimal.util';
import { DatabaseService } from '../../database/database.service';
import {
  customerAddresses,
  customerDocuments,
  customerGroups,
  customers,
} from '../../database/schema/customers.schema';
import { STORAGE_PORT, type StoragePort } from '../../storage/storage.port';
import type {
  CreateCustomerAddressDto,
  CreateCustomerDto,
  CreateCustomerGroupDto,
  ListCustomersQueryDto,
  UpdateCustomerAddressDto,
  UpdateCustomerDto,
  UpdateCustomerStatusDto,
  UploadCustomerDocumentDto,
} from '../dto/customers.dto';
import { CustomersRepository } from '../repositories/customers.repository';
import {
  maskKycReference,
  validateAndDecodeCustomerDocument,
} from '../utils/document-validation.util';

@Injectable()
export class CustomersService {
  constructor(
    private readonly customersRepository: CustomersRepository,
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
  ) {}

  private assertBranchAuthorized(ctx: TenantRequestContext, branchId?: string | null): void {
    if (branchId && !ctx.hasAllBranchAccess && !ctx.authorizedBranchIds.includes(branchId)) {
      throw new ForbiddenException('Access to this branch customer scope is not authorized');
    }
  }

  async createGroup(ctx: TenantRequestContext, dto: CreateCustomerGroupDto, requestId?: string) {
    try {
      return await this.database.withTenantContext(
        { tenantId: ctx.tenantId, userId: ctx.userId },
        async (tx) => {
          const [created] = await tx
            .insert(customerGroups)
            .values({
              tenantId: ctx.tenantId,
              code: dto.code,
              name: dto.name,
              description: dto.description ?? null,
              defaultDiscountPercent: dto.defaultDiscountPercent,
            })
            .returning();

          await this.auditLogs.record(
            {
              tenantId: ctx.tenantId,
              actorUserId: ctx.userId,
              action: 'CUSTOMER_GROUP_CREATED',
              resourceType: 'customer_group',
              resourceId: created!.id,
              requestId,
            },
            tx,
          );

          return created!;
        },
      );
    } catch (error) {
      if (error instanceof Error && error.message.includes('uq_customer_groups_tenant_code')) {
        throw new ConflictException(`Customer group code "${dto.code}" already exists`);
      }
      throw error;
    }
  }

  async listGroups(ctx: TenantRequestContext) {
    return this.customersRepository.listGroups(ctx.tenantId, ctx.userId);
  }

  async createCustomer(ctx: TenantRequestContext, dto: CreateCustomerDto, requestId?: string) {
    this.assertBranchAuthorized(ctx, dto.branchId);
    const customerCode = dto.customerCode ?? `CUST-${randomBytes(4).toString('hex').toUpperCase()}`;

    try {
      return await this.database.withTenantContext(
        { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
        async (tx) => {
          const [created] = await tx
            .insert(customers)
            .values({
              tenantId: ctx.tenantId,
              branchId: dto.branchId ?? ctx.activeBranchId ?? null,
              groupId: dto.groupId ?? null,
              customerCode,
              fullName: dto.fullName,
              mobileNumber: dto.mobileNumber,
              email: dto.email ?? null,
              dateOfBirth: dto.dateOfBirth ?? null,
              addressLine1: dto.addressLine1 ?? null,
              addressLine2: dto.addressLine2 ?? null,
              city: dto.city ?? null,
              state: dto.state ?? null,
              postalCode: dto.postalCode ?? null,
              country: dto.country,
              gstin: dto.gstin ?? null,
              kycReference: maskKycReference(dto.kycReference),
              notes: dto.notes ?? null,
              createdByUserId: ctx.userId,
            })
            .returning();

          if (dto.addressLine1 && dto.city && dto.state && dto.postalCode) {
            await tx.insert(customerAddresses).values({
              tenantId: ctx.tenantId,
              customerId: created!.id,
              addressType: 'BILLING',
              addressLine1: dto.addressLine1,
              addressLine2: dto.addressLine2 ?? null,
              city: dto.city,
              state: dto.state,
              postalCode: dto.postalCode,
              country: dto.country,
              isDefault: true,
            });
          }

          await this.auditLogs.record(
            {
              tenantId: ctx.tenantId,
              branchId: created!.branchId,
              actorUserId: ctx.userId,
              action: 'CUSTOMER_CREATED',
              resourceType: 'customer',
              resourceId: created!.id,
              requestId,
              metadata: { customerCode: created!.customerCode },
            },
            tx,
          );

          return created!;
        },
      );
    } catch (error) {
      if (error instanceof Error) {
        if (error.message.includes('uq_customers_tenant_mobile')) {
          throw new ConflictException(
            `Customer with mobile number "${dto.mobileNumber}" already exists`,
          );
        }
        if (error.message.includes('uq_customers_tenant_code')) {
          throw new ConflictException(`Customer code "${customerCode}" already exists`);
        }
      }
      throw error;
    }
  }

  async listCustomers(ctx: TenantRequestContext, query: ListCustomersQueryDto) {
    this.assertBranchAuthorized(ctx, query.branchId);
    const { items, total } = await this.customersRepository.listCustomers(
      ctx.tenantId,
      ctx.userId,
      query,
    );
    return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
  }

  async getCustomerProfile(ctx: TenantRequestContext, customerId: string) {
    const profile = await this.customersRepository.findCustomerById(
      ctx.tenantId,
      ctx.userId,
      customerId,
    );
    if (!profile) {
      throw new NotFoundException('Customer not found');
    }
    return profile;
  }

  async updateCustomer(
    ctx: TenantRequestContext,
    customerId: string,
    dto: UpdateCustomerDto,
    requestId?: string,
  ) {
    this.assertBranchAuthorized(ctx, dto.branchId);

    try {
      return await this.database.withTenantContext(
        { tenantId: ctx.tenantId, userId: ctx.userId },
        async (tx) => {
          const [existing] = await tx
            .select()
            .from(customers)
            .where(and(eq(customers.tenantId, ctx.tenantId), eq(customers.id, customerId)))
            .limit(1);

          if (!existing) {
            throw new NotFoundException('Customer not found');
          }

          const [updated] = await tx
            .update(customers)
            .set({
              ...(dto.branchId !== undefined ? { branchId: dto.branchId } : {}),
              ...(dto.groupId !== undefined ? { groupId: dto.groupId } : {}),
              ...(dto.fullName !== undefined ? { fullName: dto.fullName } : {}),
              ...(dto.mobileNumber !== undefined ? { mobileNumber: dto.mobileNumber } : {}),
              ...(dto.email !== undefined ? { email: dto.email } : {}),
              ...(dto.dateOfBirth !== undefined ? { dateOfBirth: dto.dateOfBirth } : {}),
              ...(dto.addressLine1 !== undefined ? { addressLine1: dto.addressLine1 } : {}),
              ...(dto.addressLine2 !== undefined ? { addressLine2: dto.addressLine2 } : {}),
              ...(dto.city !== undefined ? { city: dto.city } : {}),
              ...(dto.state !== undefined ? { state: dto.state } : {}),
              ...(dto.postalCode !== undefined ? { postalCode: dto.postalCode } : {}),
              ...(dto.country !== undefined ? { country: dto.country } : {}),
              ...(dto.gstin !== undefined ? { gstin: dto.gstin } : {}),
              ...(dto.kycReference !== undefined
                ? { kycReference: maskKycReference(dto.kycReference) }
                : {}),
              ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
            })
            .where(and(eq(customers.tenantId, ctx.tenantId), eq(customers.id, customerId)))
            .returning();

          await this.auditLogs.record(
            {
              tenantId: ctx.tenantId,
              branchId: updated!.branchId,
              actorUserId: ctx.userId,
              action: 'CUSTOMER_UPDATED',
              resourceType: 'customer',
              resourceId: customerId,
              requestId,
            },
            tx,
          );

          return updated!;
        },
      );
    } catch (error) {
      if (error instanceof Error && error.message.includes('uq_customers_tenant_mobile')) {
        throw new ConflictException('Another customer already uses this mobile number');
      }
      throw error;
    }
  }

  async updateCustomerStatus(
    ctx: TenantRequestContext,
    customerId: string,
    dto: UpdateCustomerStatusDto,
    requestId?: string,
  ) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId },
      async (tx) => {
        const [updated] = await tx
          .update(customers)
          .set({
            status: dto.status,
            ...(dto.notes ? { notes: dto.notes } : {}),
          })
          .where(and(eq(customers.tenantId, ctx.tenantId), eq(customers.id, customerId)))
          .returning();

        if (!updated) {
          throw new NotFoundException('Customer not found');
        }

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: updated.branchId,
            actorUserId: ctx.userId,
            action: `CUSTOMER_STATUS_${dto.status}`,
            resourceType: 'customer',
            resourceId: customerId,
            requestId,
          },
          tx,
        );

        return updated;
      },
    );
  }

  async addAddress(ctx: TenantRequestContext, customerId: string, dto: CreateCustomerAddressDto) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId },
      async (tx) => {
        const [customer] = await tx
          .select({ id: customers.id })
          .from(customers)
          .where(and(eq(customers.tenantId, ctx.tenantId), eq(customers.id, customerId)))
          .limit(1);

        if (!customer) {
          throw new NotFoundException('Customer not found');
        }

        if (dto.isDefault) {
          await tx
            .update(customerAddresses)
            .set({ isDefault: false })
            .where(
              and(
                eq(customerAddresses.tenantId, ctx.tenantId),
                eq(customerAddresses.customerId, customerId),
              ),
            );
        }

        const [created] = await tx
          .insert(customerAddresses)
          .values({
            tenantId: ctx.tenantId,
            customerId,
            addressType: dto.addressType,
            addressLine1: dto.addressLine1,
            addressLine2: dto.addressLine2 ?? null,
            city: dto.city,
            state: dto.state,
            postalCode: dto.postalCode,
            country: dto.country,
            isDefault: dto.isDefault,
          })
          .returning();

        return created!;
      },
    );
  }

  async updateAddress(
    ctx: TenantRequestContext,
    customerId: string,
    addressId: string,
    dto: UpdateCustomerAddressDto,
  ) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId },
      async (tx) => {
        if (dto.isDefault) {
          await tx
            .update(customerAddresses)
            .set({ isDefault: false })
            .where(
              and(
                eq(customerAddresses.tenantId, ctx.tenantId),
                eq(customerAddresses.customerId, customerId),
              ),
            );
        }

        const [updated] = await tx
          .update(customerAddresses)
          .set({
            ...(dto.addressType !== undefined ? { addressType: dto.addressType } : {}),
            ...(dto.addressLine1 !== undefined ? { addressLine1: dto.addressLine1 } : {}),
            ...(dto.addressLine2 !== undefined ? { addressLine2: dto.addressLine2 } : {}),
            ...(dto.city !== undefined ? { city: dto.city } : {}),
            ...(dto.state !== undefined ? { state: dto.state } : {}),
            ...(dto.postalCode !== undefined ? { postalCode: dto.postalCode } : {}),
            ...(dto.country !== undefined ? { country: dto.country } : {}),
            ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
          })
          .where(
            and(
              eq(customerAddresses.tenantId, ctx.tenantId),
              eq(customerAddresses.customerId, customerId),
              eq(customerAddresses.id, addressId),
            ),
          )
          .returning();

        if (!updated) {
          throw new NotFoundException('Customer address not found');
        }
        return updated;
      },
    );
  }

  async deleteAddress(ctx: TenantRequestContext, customerId: string, addressId: string) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId },
      async (tx) => {
        const [deleted] = await tx
          .delete(customerAddresses)
          .where(
            and(
              eq(customerAddresses.tenantId, ctx.tenantId),
              eq(customerAddresses.customerId, customerId),
              eq(customerAddresses.id, addressId),
            ),
          )
          .returning();

        if (!deleted) {
          throw new NotFoundException('Customer address not found');
        }
        return { deleted: true, addressId };
      },
    );
  }

  async uploadDocument(
    ctx: TenantRequestContext,
    customerId: string,
    dto: UploadCustomerDocumentDto,
    requestId?: string,
  ) {
    const buffer = validateAndDecodeCustomerDocument(dto.base64Content, dto.mimeType);
    const ext = dto.mimeType === 'application/pdf' ? 'pdf' : (dto.mimeType.split('/')[1] ?? 'bin');

    const uploaded = await this.storagePort.uploadObject({
      tenantId: ctx.tenantId,
      folder: `customers/${customerId}`,
      fileName: `${randomBytes(8).toString('hex')}.${ext}`,
      contentType: dto.mimeType,
      buffer,
    });

    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId },
      async (tx) => {
        const [customer] = await tx
          .select({ id: customers.id, branchId: customers.branchId })
          .from(customers)
          .where(and(eq(customers.tenantId, ctx.tenantId), eq(customers.id, customerId)))
          .limit(1);

        if (!customer) {
          throw new NotFoundException('Customer not found');
        }

        const [created] = await tx
          .insert(customerDocuments)
          .values({
            tenantId: ctx.tenantId,
            customerId,
            documentType: dto.documentType,
            referenceNumberMasked: maskKycReference(dto.referenceNumber),
            storageKey: uploaded.key,
            contentType: dto.mimeType,
            sizeBytes: buffer.byteLength,
            isVerified: false,
            uploadedByUserId: ctx.userId,
          })
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: customer.branchId,
            actorUserId: ctx.userId,
            action: 'CUSTOMER_DOCUMENT_UPLOADED',
            resourceType: 'customer_document',
            resourceId: created!.id,
            requestId,
            metadata: { customerId, documentType: dto.documentType },
          },
          tx,
        );

        return created!;
      },
    );
  }

  async listDocuments(ctx: TenantRequestContext, customerId: string) {
    return this.customersRepository.listDocuments(ctx.tenantId, ctx.userId, customerId);
  }

  async getCustomerLedger(ctx: TenantRequestContext, customerId: string) {
    const data = await this.customersRepository.getCustomerLedgerData(
      ctx.tenantId,
      ctx.userId,
      ctx.hasAllBranchAccess,
      customerId,
    );

    if (!data) {
      throw new NotFoundException('Customer not found');
    }

    let totalBilled = MoneyMath.from(0);
    for (const inv of data.invoices) {
      if (inv.status === 'CONFIRMED') {
        totalBilled = MoneyMath.add(totalBilled, inv.grandTotal);
      }
    }

    let totalPaid = MoneyMath.from(0);
    let totalRefunded = MoneyMath.from(0);
    for (const txn of data.paymentTransactions) {
      if (txn.status !== 'VERIFIED') {
        continue;
      }
      if (txn.transactionType === 'PAYMENT' || txn.transactionType === 'ADVANCE') {
        totalPaid = MoneyMath.add(totalPaid, txn.amount);
      } else if (txn.transactionType === 'REFUND') {
        totalRefunded = MoneyMath.add(totalRefunded, txn.amount);
      }
    }

    const netCollected = MoneyMath.sub(totalPaid, totalRefunded);
    const outstandingBalance = MoneyMath.sub(totalBilled, netCollected);

    const ledgerEntries = [
      ...data.invoices.map((inv) => ({
        entryType: 'INVOICE' as const,
        referenceNumber: inv.invoiceNumber,
        status: inv.status,
        debit: inv.status === 'CONFIRMED' ? inv.grandTotal : '0.0000',
        credit: '0.0000',
        occurredAt: inv.createdAt,
      })),
      ...data.paymentTransactions.map((txn) => ({
        entryType: txn.transactionType,
        referenceNumber: txn.externalReference ?? txn.id,
        status: txn.status,
        debit: txn.transactionType === 'REFUND' ? txn.amount : '0.0000',
        credit:
          txn.transactionType === 'PAYMENT' || txn.transactionType === 'ADVANCE'
            ? txn.amount
            : '0.0000',
        occurredAt: txn.createdAt,
      })),
    ].sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());

    return {
      customerId: data.customer.id,
      customerCode: data.customer.customerCode,
      fullName: data.customer.fullName,
      summary: {
        totalBilled: MoneyMath.toCurrencyString(totalBilled),
        totalPaid: MoneyMath.toCurrencyString(totalPaid),
        totalRefunded: MoneyMath.toCurrencyString(totalRefunded),
        outstandingBalance: MoneyMath.toCurrencyString(outstandingBalance),
      },
      ledgerEntries,
      returnsCount: data.salesReturns.length,
      refundsCount: data.refunds.length,
    };
  }
}
