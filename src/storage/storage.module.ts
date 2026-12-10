import { Global, Module } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service';
import { STORAGE_PORT } from './storage.port';
import { SupabaseStorageAdapter } from './supabase-storage.adapter';

@Global()
@Module({
  providers: [
    SupabaseStorageAdapter,
    {
      provide: STORAGE_PORT,
      inject: [AppConfigService, SupabaseStorageAdapter],
      useFactory: (config: AppConfigService, supabaseAdapter: SupabaseStorageAdapter) => {
        if (config.storage.driver === 's3') {
          throw new Error('S3StorageAdapter will be enabled when S3 credentials are configured');
        }
        return supabaseAdapter;
      },
    },
  ],
  exports: [STORAGE_PORT],
})
export class StorageModule {}
