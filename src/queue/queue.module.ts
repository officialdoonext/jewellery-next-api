import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service';
import { QUEUE_NAMES } from './queue.constants';

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        connection: {
          host: config.redis.host,
          port: config.redis.port,
          password: config.redis.password || undefined,
          db: config.redis.db,
          tls: config.redis.tls ? {} : undefined,
          lazyConnect: true,
          maxRetriesPerRequest: null,
        },
        prefix: `${config.redis.keyPrefix}bull`,
        defaultJobOptions: {
          attempts: config.bullmq.defaultAttempts,
          backoff: {
            type: 'exponential',
            delay: config.bullmq.backoffDelayMs,
          },
          removeOnComplete: {
            age: 86_400,
            count: 1000,
          },
          removeOnFail: false,
        },
      }),
    }),
    BullModule.registerQueue(
      { name: QUEUE_NAMES.NOTIFICATIONS },
      { name: QUEUE_NAMES.PDF_GENERATION },
      { name: QUEUE_NAMES.SCHEDULED_REMINDERS },
      { name: QUEUE_NAMES.REPORT_EXPORTS },
      { name: QUEUE_NAMES.DEAD_LETTER },
    ),
  ],
  exports: [BullModule],
})
export class QueueModule {}
