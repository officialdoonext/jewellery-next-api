import { Module } from '@nestjs/common';
import { InventoryController } from './controllers/inventory.controller';
import { TransfersController } from './controllers/transfers.controller';
import { InventoryRepository } from './repositories/inventory.repository';
import { AdjustmentsAuditsService } from './services/adjustments-audits.service';
import { StockService } from './services/stock.service';
import { TransfersService } from './services/transfers.service';

@Module({
  controllers: [TransfersController, InventoryController],
  providers: [InventoryRepository, StockService, TransfersService, AdjustmentsAuditsService],
  exports: [InventoryRepository, StockService, TransfersService, AdjustmentsAuditsService],
})
export class InventoryModule {}
