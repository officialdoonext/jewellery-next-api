import { Module } from '@nestjs/common';
import { SubscriptionEnforcementGuard } from './subscription-enforcement.guard';
import { SubscriptionsController } from './subscriptions.controller';
import { SubscriptionsRepository } from './subscriptions.repository';
import { SubscriptionsService } from './subscriptions.service';

@Module({
  controllers: [SubscriptionsController],
  providers: [SubscriptionsRepository, SubscriptionsService, SubscriptionEnforcementGuard],
  exports: [SubscriptionsRepository, SubscriptionsService, SubscriptionEnforcementGuard],
})
export class SubscriptionsModule {}
