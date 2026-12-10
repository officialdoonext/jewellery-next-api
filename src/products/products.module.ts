import { Module } from '@nestjs/common';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { BarcodesController } from './controllers/barcodes.controller';
import { CategoriesController } from './controllers/categories.controller';
import { ProductsController } from './controllers/products.controller';
import { RatesController } from './controllers/rates.controller';
import { BarcodesRepository } from './repositories/barcodes.repository';
import { CatalogRepository } from './repositories/catalog.repository';
import { RatesRepository } from './repositories/rates.repository';
import { BarcodesService } from './services/barcodes.service';
import { CatalogService } from './services/catalog.service';
import { RatesService } from './services/rates.service';

@Module({
  imports: [SubscriptionsModule],
  controllers: [CategoriesController, ProductsController, BarcodesController, RatesController],
  providers: [
    CatalogRepository,
    BarcodesRepository,
    RatesRepository,
    CatalogService,
    BarcodesService,
    RatesService,
  ],
  exports: [
    CatalogRepository,
    BarcodesRepository,
    RatesRepository,
    CatalogService,
    BarcodesService,
    RatesService,
  ],
})
export class ProductsModule {}
