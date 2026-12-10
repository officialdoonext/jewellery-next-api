import { Global, Module } from '@nestjs/common';
import { DatabaseService } from './database.service';
import { TenantContextRepository } from './tenant-context.repository';

@Global()
@Module({
  providers: [DatabaseService, TenantContextRepository],
  exports: [DatabaseService, TenantContextRepository],
})
export class DatabaseModule {}
