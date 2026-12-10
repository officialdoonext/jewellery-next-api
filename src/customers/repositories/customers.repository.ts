import { Injectable } from '@nestjs/common';
import { and, count, desc, eq, ilike, or } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service';
import {
  customerAddresses,
  customerDocuments,
  customerGroups,
  customers,
} from '../../database/schema/customers.schema';
import {
  invoices,
  paymentTransactions,
  refunds,
  salesReturns,
} from '../../database/schema/sales.schema';
import type { ListCustomersQueryDto } from '../dto/customers.dto';

@Injectable()
export class CustomersRepository {
  constructor(private readonly database: DatabaseService) {}

  async listGroups(tenantId: string, userId: string) {
    return this.database.withTenantContext({ tenantId, userId }, async (tx) => {
      return tx
        .select()
        .from(customerGroups)
        .where(eq(customerGroups.tenantId, tenantId))
        .orderBy(customerGroups.name);
    });
  }

  async listCustomers(tenantId: string, userId: string, query: ListCustomersQueryDto) {
    return this.database.withTenantContext(
      { tenantId, userId, hasAllBranchAccess: true },
      async (tx) => {
        const conditions = [eq(customers.tenantId, tenantId)];

        if (query.status) {
          conditions.push(eq(customers.status, query.status));
        }
        if (query.groupId) {
          conditions.push(eq(customers.groupId, query.groupId));
        }
        if (query.branchId) {
          conditions.push(eq(customers.branchId, query.branchId));
        }
        if (query.search) {
          const term = `%${query.search}%`;
          const searchCond = or(
            ilike(customers.fullName, term),
            ilike(customers.mobileNumber, term),
            ilike(customers.customerCode, term),
            ilike(customers.email, term),
          );
          if (searchCond) {
            conditions.push(searchCond);
          }
        }

        const whereClause = and(...conditions);
        const offset = (query.page - 1) * query.limit;

        const [items, totalRows] = await Promise.all([
          tx
            .select()
            .from(customers)
            .where(whereClause)
            .orderBy(desc(customers.createdAt))
            .limit(query.limit)
            .offset(offset),
          tx.select({ total: count() }).from(customers).where(whereClause),
        ]);

        return { items, total: totalRows[0]?.total ?? 0 };
      },
    );
  }

  async findCustomerById(tenantId: string, userId: string, customerId: string) {
    return this.database.withTenantContext({ tenantId, userId }, async (tx) => {
      const [customer] = await tx
        .select()
        .from(customers)
        .where(and(eq(customers.tenantId, tenantId), eq(customers.id, customerId)))
        .limit(1);

      if (!customer) {
        return null;
      }

      const [addresses, documents] = await Promise.all([
        tx
          .select()
          .from(customerAddresses)
          .where(
            and(
              eq(customerAddresses.tenantId, tenantId),
              eq(customerAddresses.customerId, customerId),
            ),
          )
          .orderBy(desc(customerAddresses.isDefault), customerAddresses.createdAt),
        tx
          .select()
          .from(customerDocuments)
          .where(
            and(
              eq(customerDocuments.tenantId, tenantId),
              eq(customerDocuments.customerId, customerId),
            ),
          )
          .orderBy(desc(customerDocuments.createdAt)),
      ]);

      return { ...customer, addresses, documents };
    });
  }

  async listDocuments(tenantId: string, userId: string, customerId: string) {
    return this.database.withTenantContext({ tenantId, userId }, async (tx) => {
      return tx
        .select()
        .from(customerDocuments)
        .where(
          and(
            eq(customerDocuments.tenantId, tenantId),
            eq(customerDocuments.customerId, customerId),
          ),
        )
        .orderBy(desc(customerDocuments.createdAt));
    });
  }

  async getCustomerLedgerData(
    tenantId: string,
    userId: string,
    hasAllBranchAccess: boolean,
    customerId: string,
  ) {
    return this.database.withTenantContext({ tenantId, userId, hasAllBranchAccess }, async (tx) => {
      const [customer] = await tx
        .select()
        .from(customers)
        .where(and(eq(customers.tenantId, tenantId), eq(customers.id, customerId)))
        .limit(1);

      if (!customer) {
        return null;
      }

      const [invoiceRows, txRows, returnRows, refundRows] = await Promise.all([
        tx
          .select()
          .from(invoices)
          .where(and(eq(invoices.tenantId, tenantId), eq(invoices.customerId, customerId)))
          .orderBy(desc(invoices.createdAt))
          .limit(100),
        tx
          .select()
          .from(paymentTransactions)
          .where(
            and(
              eq(paymentTransactions.tenantId, tenantId),
              eq(paymentTransactions.customerId, customerId),
            ),
          )
          .orderBy(desc(paymentTransactions.createdAt))
          .limit(100),
        tx
          .select()
          .from(salesReturns)
          .where(and(eq(salesReturns.tenantId, tenantId), eq(salesReturns.customerId, customerId)))
          .orderBy(desc(salesReturns.createdAt))
          .limit(100),
        tx
          .select()
          .from(refunds)
          .where(and(eq(refunds.tenantId, tenantId), eq(refunds.customerId, customerId)))
          .orderBy(desc(refunds.createdAt))
          .limit(100),
      ]);

      return {
        customer,
        invoices: invoiceRows,
        paymentTransactions: txRows,
        salesReturns: returnRows,
        refunds: refundRows,
      };
    });
  }
}
