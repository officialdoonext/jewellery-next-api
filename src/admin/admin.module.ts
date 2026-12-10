import { Module } from '@nestjs/common';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { TenantsModule } from '../tenants/tenants.module';
import { AdminAuditLogsController } from './controllers/admin-audit-logs.controller';
import { AdminBillingController } from './controllers/admin-billing.controller';
import { AdminDashboardController } from './controllers/admin-dashboard.controller';
import { AdminPlansController } from './controllers/admin-plans.controller';
import { AdminPlatformUsersController } from './controllers/admin-platform-users.controller';
import { AdminSecurityController } from './controllers/admin-security.controller';
import { AdminSubscriptionsController } from './controllers/admin-subscriptions.controller';
import { AdminSupportController } from './controllers/admin-support.controller';
import { AdminTenantsController } from './controllers/admin-tenants.controller';
import { AdminUsageController } from './controllers/admin-usage.controller';
import { BillingWebhooksController } from './controllers/billing-webhooks.controller';
import { BILLING_PROVIDER_PORT } from './providers/billing-provider.port';
import { HmacBillingProvider } from './providers/hmac-billing-provider';
import { AdminDashboardRepository } from './repositories/admin-dashboard.repository';
import { AdminOperationsRepository } from './repositories/admin-operations.repository';
import { AdminPlansBillingRepository } from './repositories/admin-plans-billing.repository';
import { AdminTenantsRepository } from './repositories/admin-tenants.repository';
import { AdminBillingService } from './services/admin-billing.service';
import { AdminDashboardService } from './services/admin-dashboard.service';
import { AdminPlansService } from './services/admin-plans.service';
import { AdminSecurityService } from './services/admin-security.service';
import { AdminSubscriptionsService } from './services/admin-subscriptions.service';
import { AdminSupportService } from './services/admin-support.service';
import { AdminTenantsService } from './services/admin-tenants.service';
import { AdminUsageService } from './services/admin-usage.service';

@Module({
  imports: [TenantsModule, SubscriptionsModule],
  controllers: [
    AdminDashboardController,
    AdminTenantsController,
    AdminPlansController,
    AdminSubscriptionsController,
    AdminBillingController,
    BillingWebhooksController,
    AdminUsageController,
    AdminSupportController,
    AdminPlatformUsersController,
    AdminAuditLogsController,
    AdminSecurityController,
  ],
  providers: [
    HmacBillingProvider,
    {
      provide: BILLING_PROVIDER_PORT,
      useExisting: HmacBillingProvider,
    },
    AdminDashboardRepository,
    AdminTenantsRepository,
    AdminPlansBillingRepository,
    AdminOperationsRepository,
    AdminDashboardService,
    AdminTenantsService,
    AdminPlansService,
    AdminSubscriptionsService,
    AdminBillingService,
    AdminUsageService,
    AdminSupportService,
    AdminSecurityService,
  ],
})
export class AdminModule {}
