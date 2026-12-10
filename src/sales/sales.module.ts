import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module';
import { InventoryModule } from '../inventory/inventory.module';
import { ProductsModule } from '../products/products.module';
import { OrdersQuotationsController } from './controllers/orders-quotations.controller';
import { SalesController } from './controllers/sales.controller';
import { SalesRepository } from './repositories/sales.repository';
import { InvoiceSequencesService } from './services/invoice-sequences.service';
import { InvoicesService } from './services/invoices.service';
import { OrdersService } from './services/orders.service';
import { PaymentsService } from './services/payments.service';
import { QuotationsService } from './services/quotations.service';
import { ReturnsExchangesService } from './services/returns-exchanges.service';

@Module({
  imports: [CustomersModule, ProductsModule, InventoryModule],
  controllers: [OrdersQuotationsController, SalesController],
  providers: [
    SalesRepository,
    InvoiceSequencesService,
    InvoicesService,
    PaymentsService,
    OrdersService,
    QuotationsService,
    ReturnsExchangesService,
  ],
  exports: [
    SalesRepository,
    InvoiceSequencesService,
    InvoicesService,
    PaymentsService,
    OrdersService,
    QuotationsService,
    ReturnsExchangesService,
  ],
})
export class SalesModule {}
