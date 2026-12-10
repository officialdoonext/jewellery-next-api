CREATE TYPE "public"."subscription_invoice_status" AS ENUM('DRAFT', 'OPEN', 'PAID', 'VOID', 'UNCOLLECTIBLE');--> statement-breakpoint
CREATE TYPE "public"."support_ticket_category" AS ENUM('BILLING', 'TECHNICAL', 'ONBOARDING', 'SECURITY', 'FEATURE_REQUEST', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."support_ticket_priority" AS ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');--> statement-breakpoint
CREATE TYPE "public"."support_ticket_status" AS ENUM('OPEN', 'IN_PROGRESS', 'WAITING_ON_TENANT', 'RESOLVED', 'CLOSED');--> statement-breakpoint
CREATE TYPE "public"."webhook_event_status" AS ENUM('RECEIVED', 'PROCESSED', 'IGNORED', 'FAILED');--> statement-breakpoint
CREATE TABLE "billing_webhook_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"provider" varchar(32) NOT NULL,
	"event_id" varchar(128) NOT NULL,
	"event_type" varchar(100) NOT NULL,
	"signature_verified" boolean DEFAULT false NOT NULL,
	"payload_hash" varchar(128) NOT NULL,
	"status" "webhook_event_status" DEFAULT 'RECEIVED' NOT NULL,
	"processed_at" timestamp with time zone,
	"error_message" text,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "billing_webhook_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "subscription_invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"subscription_id" uuid NOT NULL,
	"invoice_number" varchar(64) NOT NULL,
	"status" "subscription_invoice_status" DEFAULT 'OPEN' NOT NULL,
	"subtotal_amount" numeric(18, 4) NOT NULL,
	"tax_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"total_amount" numeric(18, 4) NOT NULL,
	"currency_code" varchar(3) DEFAULT 'INR' NOT NULL,
	"billing_period_start" timestamp with time zone NOT NULL,
	"billing_period_end" timestamp with time zone NOT NULL,
	"due_date" timestamp with time zone NOT NULL,
	"paid_at" timestamp with time zone,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "uq_subscription_invoices_tenant_id_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "chk_subscription_invoices_amounts_non_neg" CHECK ("subscription_invoices"."subtotal_amount" >= 0 AND "subscription_invoices"."tax_amount" >= 0 AND "subscription_invoices"."total_amount" >= 0)
);
--> statement-breakpoint
ALTER TABLE "subscription_invoices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "platform_admins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"status" "user_status" DEFAULT 'ACTIVE' NOT NULL,
	"require_mfa" boolean DEFAULT true NOT NULL,
	"custom_permissions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"granted_by" uuid,
	"suspended_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "platform_admins" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "platform_usage_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"snapshot_date" date NOT NULL,
	"tenant_id" uuid,
	"branch_count" integer DEFAULT 0 NOT NULL,
	"user_count" integer DEFAULT 0 NOT NULL,
	"api_requests_count" integer DEFAULT 0 NOT NULL,
	"storage_used_bytes" bigint DEFAULT 0 NOT NULL,
	"background_jobs_count" integer DEFAULT 0 NOT NULL,
	"mrr_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	CONSTRAINT "chk_platform_usage_non_negative" CHECK ("platform_usage_snapshots"."branch_count" >= 0 AND "platform_usage_snapshots"."user_count" >= 0 AND "platform_usage_snapshots"."api_requests_count" >= 0 AND "platform_usage_snapshots"."storage_used_bytes" >= 0 AND "platform_usage_snapshots"."background_jobs_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "platform_usage_snapshots" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "support_access_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"admin_user_id" uuid NOT NULL,
	"ticket_id" uuid,
	"reason" text NOT NULL,
	"granted_by_user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "chk_support_access_reason_len" CHECK (char_length("support_access_grants"."reason") >= 10)
);
--> statement-breakpoint
ALTER TABLE "support_access_grants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "support_ticket_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ticket_id" uuid NOT NULL,
	"sender_user_id" uuid,
	"is_internal_note" boolean DEFAULT false NOT NULL,
	"message" text NOT NULL,
	"attachments" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "support_ticket_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "support_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ticket_number" varchar(32) NOT NULL,
	"tenant_id" uuid,
	"created_by_user_id" uuid,
	"assigned_admin_id" uuid,
	"category" "support_ticket_category" DEFAULT 'TECHNICAL' NOT NULL,
	"priority" "support_ticket_priority" DEFAULT 'MEDIUM' NOT NULL,
	"status" "support_ticket_status" DEFAULT 'OPEN' NOT NULL,
	"subject" varchar(200) NOT NULL,
	"description" text NOT NULL,
	"resolution_summary" text,
	"resolved_at" timestamp with time zone,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "support_tickets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "subscription_payments" DROP CONSTRAINT "chk_subscription_payments_amount_non_neg";--> statement-breakpoint
ALTER TABLE "subscription_plans" DROP CONSTRAINT "chk_plans_price_non_negative";--> statement-breakpoint
ALTER TABLE "subscription_plans" DROP CONSTRAINT "chk_plans_limits_positive";--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD COLUMN "invoice_id" uuid;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD COLUMN "refunded_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD COLUMN "failure_code" varchar(64);--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD COLUMN "failure_reason" text;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD COLUMN "refund_reason" text;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD COLUMN "refunded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD COLUMN "monthly_price_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD COLUMN "annual_price_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD COLUMN "api_rate_limit_per_min" integer DEFAULT 120 NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD COLUMN "monthly_api_quota" integer DEFAULT 500000 NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD COLUMN "allowed_modules" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "suspended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "suspension_reason" text;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "max_storage_mb_override" integer;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "api_rate_limit_override" integer;--> statement-breakpoint
ALTER TABLE "subscription_invoices" ADD CONSTRAINT "fk_subscription_invoices_tenant_sub" FOREIGN KEY ("tenant_id","subscription_id") REFERENCES "public"."subscriptions"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_admins" ADD CONSTRAINT "platform_admins_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_admins" ADD CONSTRAINT "platform_admins_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_admins" ADD CONSTRAINT "platform_admins_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_usage_snapshots" ADD CONSTRAINT "platform_usage_snapshots_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_access_grants" ADD CONSTRAINT "support_access_grants_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_access_grants" ADD CONSTRAINT "support_access_grants_admin_user_id_users_id_fk" FOREIGN KEY ("admin_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_access_grants" ADD CONSTRAINT "support_access_grants_ticket_id_support_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."support_tickets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_access_grants" ADD CONSTRAINT "support_access_grants_granted_by_user_id_users_id_fk" FOREIGN KEY ("granted_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_ticket_messages" ADD CONSTRAINT "support_ticket_messages_ticket_id_support_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."support_tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_ticket_messages" ADD CONSTRAINT "support_ticket_messages_sender_user_id_users_id_fk" FOREIGN KEY ("sender_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_assigned_admin_id_users_id_fk" FOREIGN KEY ("assigned_admin_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_billing_webhook_provider_event" ON "billing_webhook_events" USING btree ("provider","event_id");--> statement-breakpoint
CREATE INDEX "idx_billing_webhook_status_created" ON "billing_webhook_events" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_subscription_invoices_number" ON "subscription_invoices" USING btree ("invoice_number");--> statement-breakpoint
CREATE INDEX "idx_subscription_invoices_tenant_status" ON "subscription_invoices" USING btree ("tenant_id","status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_platform_admins_user_id" ON "platform_admins" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_platform_admins_status" ON "platform_admins" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_platform_usage_date_tenant" ON "platform_usage_snapshots" USING btree ("snapshot_date","tenant_id") WHERE "platform_usage_snapshots"."tenant_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_platform_usage_date_global" ON "platform_usage_snapshots" USING btree ("snapshot_date") WHERE "platform_usage_snapshots"."tenant_id" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_platform_usage_tenant_date" ON "platform_usage_snapshots" USING btree ("tenant_id","snapshot_date");--> statement-breakpoint
CREATE INDEX "idx_support_access_grants_admin_tenant" ON "support_access_grants" USING btree ("admin_user_id","tenant_id","is_active");--> statement-breakpoint
CREATE INDEX "idx_support_ticket_messages_ticket" ON "support_ticket_messages" USING btree ("ticket_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_support_tickets_number" ON "support_tickets" USING btree ("ticket_number");--> statement-breakpoint
CREATE INDEX "idx_support_tickets_status_priority" ON "support_tickets" USING btree ("status","priority","created_at");--> statement-breakpoint
CREATE INDEX "idx_support_tickets_tenant_status" ON "support_tickets" USING btree ("tenant_id","status");--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "fk_subscription_payments_tenant_inv" FOREIGN KEY ("tenant_id","invoice_id") REFERENCES "public"."subscription_invoices"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_subscription_payments_status_created" ON "subscription_payments" USING btree ("status","created_at");--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "chk_subscription_payments_amount_non_neg" CHECK ("subscription_payments"."amount" >= 0 AND "subscription_payments"."refunded_amount" >= 0 AND "subscription_payments"."refunded_amount" <= "subscription_payments"."amount");--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD CONSTRAINT "chk_plans_price_non_negative" CHECK ("subscription_plans"."price_amount" >= 0 AND "subscription_plans"."monthly_price_amount" >= 0 AND "subscription_plans"."annual_price_amount" >= 0);--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD CONSTRAINT "chk_plans_limits_positive" CHECK ("subscription_plans"."max_branches" >= 1 AND "subscription_plans"."max_users" >= 1 AND "subscription_plans"."max_products" >= 1 AND "subscription_plans"."max_storage_mb" >= 100 AND "subscription_plans"."api_rate_limit_per_min" >= 10 AND "subscription_plans"."monthly_api_quota" >= 1000);--> statement-breakpoint
CREATE POLICY "billing_webhook_events_admin_policy" ON "billing_webhook_events" AS PERMISSIVE FOR ALL TO public USING (NULLIF(current_setting('app.is_super_admin', true), '') = 'true') WITH CHECK (NULLIF(current_setting('app.is_super_admin', true), '') = 'true');--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "subscription_invoices" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "subscription_invoices"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "subscription_invoices"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "platform_admins_select_policy" ON "platform_admins" AS PERMISSIVE FOR SELECT TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "platform_admins"."user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "platform_admins_write_policy" ON "platform_admins" AS PERMISSIVE FOR ALL TO public USING (NULLIF(current_setting('app.is_super_admin', true), '') = 'true') WITH CHECK (NULLIF(current_setting('app.is_super_admin', true), '') = 'true');--> statement-breakpoint
CREATE POLICY "platform_usage_admin_policy" ON "platform_usage_snapshots" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "platform_usage_snapshots"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK (NULLIF(current_setting('app.is_super_admin', true), '') = 'true');--> statement-breakpoint
CREATE POLICY "support_access_grants_admin_policy" ON "support_access_grants" AS PERMISSIVE FOR ALL TO public USING (NULLIF(current_setting('app.is_super_admin', true), '') = 'true') WITH CHECK (NULLIF(current_setting('app.is_super_admin', true), '') = 'true');--> statement-breakpoint
CREATE POLICY "support_ticket_messages_policy" ON "support_ticket_messages" AS PERMISSIVE FOR ALL TO public USING ((
        NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
        OR (
          "support_ticket_messages"."is_internal_note" = false
          AND EXISTS (
            SELECT 1 FROM support_tickets st
            WHERE st.id = "support_ticket_messages"."ticket_id"
              AND st.tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
          )
        )
      )) WITH CHECK ((
        NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
        OR (
          "support_ticket_messages"."is_internal_note" = false
          AND EXISTS (
            SELECT 1 FROM support_tickets st
            WHERE st.id = "support_ticket_messages"."ticket_id"
              AND st.tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
          )
        )
      ));--> statement-breakpoint
CREATE POLICY "support_tickets_select_policy" ON "support_tickets" AS PERMISSIVE FOR SELECT TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "support_tickets"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "support_tickets_write_policy" ON "support_tickets" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "support_tickets"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "support_tickets"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));