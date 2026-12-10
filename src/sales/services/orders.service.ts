import {
  BadRequestException,
  ForbiddenException,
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
  invoicePayments,
  orderItems,
  orders,
  paymentTransactions,
} from '../../database/schema/sales.schema';
import type { CreateOrderDto, UpdateOrderStatusDto } from '../dto/sales.dto';
import { SalesRepository } from '../repositories/sales.repository';
import { InvoiceSequencesService } from './invoice-sequences.service';

@Injectable()
export class OrdersService {
  constructor(
    private readonly salesRepository: SalesRepository,
    private readonly sequencesService: InvoiceSequencesService,
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  private assertBranchAuthorized(ctx: TenantRequestContext, branchId: string): void {
    if (!ctx.hasAllBranchAccess && !ctx.authorizedBranchIds.includes(branchId)) {
      throw new ForbiddenException('Access to this branch orders is not authorized');
    }
  }

  async createOrder(ctx: TenantRequestContext, dto: CreateOrderDto, requestId?: string) {
    this.assertBranchAuthorized(ctx, dto.branchId);

    return this.database.withTenantContext(
      {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        branchId: dto.branchId,
        hasAllBranchAccess: ctx.hasAllBranchAccess,
      },
      async (tx) => {
        const customer = await this.salesRepository.findCustomerByIdInTx(
          tx,
          ctx.tenantId,
          dto.customerId,
        );
        if (!customer) {
          throw new NotFoundException('Customer not found in current tenant');
        }

        let estimatedTotal = MoneyMath.from(0);
        for (const item of dto.items) {
          estimatedTotal = MoneyMath.add(
            estimatedTotal,
            MoneyMath.mul(item.estimatedPrice, item.quantity),
          );
        }

        const advance = MoneyMath.from(dto.advancePaid);
        if (advance.gt(estimatedTotal)) {
          throw new BadRequestException('Advance payment cannot exceed estimated order total');
        }
        const remaining = MoneyMath.sub(estimatedTotal, advance);

        const seq = await this.sequencesService.allocateNextNumber(tx, {
          tenantId: ctx.tenantId,
          branchId: dto.branchId,
          documentType: 'ORDER',
          documentDate: dto.orderDate,
        });

        const nowIso = new Date().toISOString();
        const [createdOrder] = await tx
          .insert(orders)
          .values({
            tenantId: ctx.tenantId,
            branchId: dto.branchId,
            customerId: dto.customerId,
            orderNumber: seq.documentNumber,
            orderDate: dto.orderDate,
            expectedDeliveryDate: dto.expectedDeliveryDate ?? null,
            status: 'PENDING',
            estimatedTotal: MoneyMath.toCurrencyString(estimatedTotal, 4),
            advancePaid: MoneyMath.toCurrencyString(advance, 4),
            remainingAmount: MoneyMath.toCurrencyString(remaining, 4),
            assignedEmployeeId: dto.assignedEmployeeId ?? ctx.userId,
            statusHistory: [
              { status: 'PENDING', changedAt: nowIso, changedBy: ctx.userId, notes: dto.notes },
            ],
            notes: dto.notes ?? null,
            createdByUserId: ctx.userId,
          })
          .returning();

        const insertedItems = await tx
          .insert(orderItems)
          .values(
            dto.items.map((item) => ({
              tenantId: ctx.tenantId,
              branchId: dto.branchId,
              orderId: createdOrder!.id,
              productId: item.productId ?? null,
              itemDescription: item.itemDescription,
              purityCode: item.purityCode,
              estimatedGrossWeight: item.estimatedGrossWeight,
              estimatedNetWeight: item.estimatedNetWeight,
              quantity: item.quantity,
              customSpecifications: item.customSpecifications,
              estimatedPrice: item.estimatedPrice,
            })),
          )
          .returning();

        if (advance.gt(0)) {
          const receiptSeq = await this.sequencesService.allocateNextNumber(tx, {
            tenantId: ctx.tenantId,
            branchId: dto.branchId,
            documentType: 'PAYMENT_RECEIPT',
            documentDate: dto.orderDate,
          });
          const method = dto.advancePaymentMethod ?? 'CASH';
          const [payment] = await tx
            .insert(invoicePayments)
            .values({
              tenantId: ctx.tenantId,
              branchId: dto.branchId,
              orderId: createdOrder!.id,
              customerId: dto.customerId,
              receiptNumber: receiptSeq.documentNumber,
              paymentMethod: method,
              status: 'VERIFIED',
              amount: MoneyMath.toCurrencyString(advance, 4),
              isAdvance: true,
              verifiedAt: new Date(),
              verifiedByUserId: ctx.userId,
              collectedByUserId: ctx.userId,
              notes: `Advance for order ${seq.documentNumber}`,
            })
            .returning();

          await tx.insert(paymentTransactions).values({
            tenantId: ctx.tenantId,
            branchId: dto.branchId,
            customerId: dto.customerId,
            orderId: createdOrder!.id,
            invoicePaymentId: payment!.id,
            transactionType: 'ADVANCE',
            paymentMethod: method,
            status: 'VERIFIED',
            amount: MoneyMath.toCurrencyString(advance, 4),
            recordedByUserId: ctx.userId,
          });
        }

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: dto.branchId,
            actorUserId: ctx.userId,
            action: 'ORDER_CREATED',
            resourceType: 'order',
            resourceId: createdOrder!.id,
            requestId,
            metadata: { orderNumber: seq.documentNumber },
          },
          tx,
        );

        return { ...createdOrder!, items: insertedItems };
      },
    );
  }

  async listOrders(ctx: TenantRequestContext, page: number, limit: number, branchId?: string) {
    if (branchId) {
      this.assertBranchAuthorized(ctx, branchId);
    }
    const { items, total } = await this.salesRepository.listOrders(
      ctx.tenantId,
      ctx.userId,
      ctx.hasAllBranchAccess,
      ctx.authorizedBranchIds,
      page,
      limit,
      branchId,
    );
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async getOrderDetails(ctx: TenantRequestContext, orderId: string) {
    const order = await this.salesRepository.findOrderDetails(
      ctx.tenantId,
      ctx.userId,
      ctx.hasAllBranchAccess,
      orderId,
    );
    if (!order) {
      throw new NotFoundException('Order not found');
    }
    this.assertBranchAuthorized(ctx, order.branchId);
    return order;
  }

  async updateOrderStatus(
    ctx: TenantRequestContext,
    orderId: string,
    dto: UpdateOrderStatusDto,
    requestId?: string,
  ) {
    return this.database.withTenantContext(
      { tenantId: ctx.tenantId, userId: ctx.userId, hasAllBranchAccess: ctx.hasAllBranchAccess },
      async (tx) => {
        const [order] = await tx
          .select()
          .from(orders)
          .where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.id, orderId)))
          .for('update')
          .limit(1);

        if (!order) {
          throw new NotFoundException('Order not found');
        }
        this.assertBranchAuthorized(ctx, order.branchId);

        if (order.status === 'DELIVERED' || order.status === 'CANCELLED') {
          throw new BadRequestException(`Cannot change status once order is ${order.status}`);
        }

        const nextHistory = [
          ...order.statusHistory,
          {
            status: dto.status,
            changedAt: new Date().toISOString(),
            changedBy: ctx.userId,
            ...(dto.notes ? { notes: dto.notes } : {}),
          },
        ];

        const [updated] = await tx
          .update(orders)
          .set({
            status: dto.status,
            statusHistory: nextHistory,
          })
          .where(eq(orders.id, orderId))
          .returning();

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            branchId: order.branchId,
            actorUserId: ctx.userId,
            action: `ORDER_STATUS_${dto.status}`,
            resourceType: 'order',
            resourceId: orderId,
            requestId,
          },
          tx,
        );

        return updated!;
      },
    );
  }
}
