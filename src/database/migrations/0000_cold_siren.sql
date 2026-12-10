CREATE TYPE "public"."billing_cycle" AS ENUM('MONTHLY', 'YEARLY');--> statement-breakpoint
CREATE TYPE "public"."branch_type" AS ENUM('MAIN', 'RETAIL', 'LOAN_CENTER', 'WAREHOUSE');--> statement-breakpoint
CREATE TYPE "public"."membership_status" AS ENUM('INVITED', 'ACTIVE', 'SUSPENDED');--> statement-breakpoint
CREATE TYPE "public"."permission_action" AS ENUM('view', 'create', 'edit', 'delete', 'approve', 'cancel', 'export', 'print');--> statement-breakpoint
CREATE TYPE "public"."role_scope" AS ENUM('PLATFORM', 'TENANT');--> statement-breakpoint
CREATE TYPE "public"."subscription_payment_status" AS ENUM('PENDING', 'SUCCEEDED', 'FAILED', 'REFUNDED');--> statement-breakpoint
CREATE TYPE "public"."subscription_status" AS ENUM('TRIAL', 'ACTIVE', 'PAST_DUE', 'CANCELLED', 'EXPIRED');--> statement-breakpoint
CREATE TYPE "public"."tenant_status" AS ENUM('PENDING_ONBOARDING', 'TRIAL', 'ACTIVE', 'SUSPENDED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."user_status" AS ENUM('INVITED', 'ACTIVE', 'SUSPENDED');--> statement-breakpoint
CREATE TABLE "tenant_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"gstin" varchar(20),
	"pan" varchar(20),
	"hallmark_license_no" varchar(64),
	"bis_registration_no" varchar(64),
	"email" varchar(255) NOT NULL,
	"phone" varchar(32) NOT NULL,
	"website" varchar(255),
	"address_line1" varchar(255) NOT NULL,
	"address_line2" varchar(255),
	"city" varchar(100) NOT NULL,
	"state" varchar(100) NOT NULL,
	"postal_code" varchar(20) NOT NULL,
	"country" varchar(2) DEFAULT 'IN' NOT NULL,
	"logo_key" varchar(512),
	CONSTRAINT "chk_tenant_profiles_country_len" CHECK (char_length("tenant_profiles"."country") = 2)
);
--> statement-breakpoint
ALTER TABLE "tenant_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tenant_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"fiscal_year_start_month" integer DEFAULT 4 NOT NULL,
	"invoice_prefix" varchar(16) DEFAULT 'INV' NOT NULL,
	"loan_prefix" varchar(16) DEFAULT 'GL' NOT NULL,
	"scheme_prefix" varchar(16) DEFAULT 'SCH' NOT NULL,
	"default_gst_rate" numeric(8, 4) DEFAULT '3.0000' NOT NULL,
	"enable_maker_checker" boolean DEFAULT true NOT NULL,
	"require_mfa_for_gold_release" boolean DEFAULT true NOT NULL,
	"allow_negative_stock" boolean DEFAULT false NOT NULL,
	"extra_settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "chk_tenant_settings_fiscal_month" CHECK ("tenant_settings"."fiscal_year_start_month" BETWEEN 1 AND 12),
	CONSTRAINT "chk_tenant_settings_gst_non_negative" CHECK ("tenant_settings"."default_gst_rate" >= 0)
);
--> statement-breakpoint
ALTER TABLE "tenant_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tenants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"code" varchar(64) NOT NULL,
	"legal_name" varchar(200) NOT NULL,
	"trade_name" varchar(200) NOT NULL,
	"status" "tenant_status" DEFAULT 'PENDING_ONBOARDING' NOT NULL,
	"timezone" varchar(64) DEFAULT 'Asia/Kolkata' NOT NULL,
	"currency_code" varchar(3) DEFAULT 'INR' NOT NULL,
	"onboarding_completed_at" timestamp with time zone,
	"suspended_at" timestamp with time zone,
	"suspension_reason" text,
	CONSTRAINT "chk_tenants_currency_code_len" CHECK (char_length("tenants"."currency_code") = 3)
);
--> statement-breakpoint
ALTER TABLE "tenants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "branches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"code" varchar(32) NOT NULL,
	"name" varchar(150) NOT NULL,
	"branch_type" "branch_type" DEFAULT 'RETAIL' NOT NULL,
	"phone" varchar(32),
	"email" varchar(255),
	"gstin" varchar(20),
	"address_line1" varchar(255) NOT NULL,
	"address_line2" varchar(255),
	"city" varchar(100) NOT NULL,
	"state" varchar(100) NOT NULL,
	"postal_code" varchar(20) NOT NULL,
	"country" varchar(2) DEFAULT 'IN' NOT NULL,
	"timezone" varchar(64) DEFAULT 'Asia/Kolkata' NOT NULL,
	"is_head_office" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "uq_branches_tenant_id_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "chk_branches_country_len" CHECK (char_length("branches"."country") = 2)
);
--> statement-breakpoint
ALTER TABLE "branches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"auth_provider_id" uuid NOT NULL,
	"email" varchar(255) NOT NULL,
	"mobile_number" varchar(32),
	"full_name" varchar(150) NOT NULL,
	"avatar_key" varchar(512),
	"status" "user_status" DEFAULT 'ACTIVE' NOT NULL,
	"is_platform_admin" boolean DEFAULT false NOT NULL,
	"mfa_enabled" boolean DEFAULT false NOT NULL,
	"last_login_at" timestamp with time zone,
	"suspended_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "permissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"module" varchar(64) NOT NULL,
	"action" "permission_action" NOT NULL,
	"code" varchar(128) NOT NULL,
	"description" text
);
--> statement-breakpoint
ALTER TABLE "permissions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "role_permissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"role_id" uuid NOT NULL,
	"permission_id" uuid NOT NULL,
	"tenant_id" uuid
);
--> statement-breakpoint
ALTER TABLE "role_permissions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid,
	"scope" "role_scope" DEFAULT 'TENANT' NOT NULL,
	"code" varchar(64) NOT NULL,
	"name" varchar(100) NOT NULL,
	"description" text,
	"is_system" boolean DEFAULT false NOT NULL,
	"is_tenant_wide_default" boolean DEFAULT false NOT NULL,
	CONSTRAINT "chk_roles_system_vs_tenant" CHECK (("roles"."is_system" = true AND "roles"."tenant_id" IS NULL) OR ("roles"."is_system" = false AND "roles"."tenant_id" IS NOT NULL AND "roles"."scope" = 'TENANT'))
);
--> statement-breakpoint
ALTER TABLE "roles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tenant_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"status" "membership_status" DEFAULT 'ACTIVE' NOT NULL,
	"has_all_branch_access" boolean DEFAULT false NOT NULL,
	"invited_by" uuid,
	"invited_at" timestamp with time zone,
	"joined_at" timestamp with time zone,
	"suspended_at" timestamp with time zone,
	CONSTRAINT "uq_tenant_memberships_tenant_id_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "uq_tenant_memberships_tenant_user_id" UNIQUE("tenant_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "tenant_memberships" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "user_branch_access" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"granted_by" uuid
);
--> statement-breakpoint
ALTER TABLE "user_branch_access" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "subscription_features" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"plan_id" uuid NOT NULL,
	"feature_key" varchar(64) NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"limit_value" integer,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "subscription_features" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "subscription_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"subscription_id" uuid NOT NULL,
	"amount" numeric(18, 4) NOT NULL,
	"currency_code" varchar(3) DEFAULT 'INR' NOT NULL,
	"status" "subscription_payment_status" DEFAULT 'PENDING' NOT NULL,
	"payment_provider" varchar(32) NOT NULL,
	"provider_reference" varchar(128),
	"paid_at" timestamp with time zone,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	CONSTRAINT "chk_subscription_payments_amount_non_neg" CHECK ("subscription_payments"."amount" >= 0),
	CONSTRAINT "chk_subscription_payments_currency_len" CHECK (char_length("subscription_payments"."currency_code") = 3)
);
--> statement-breakpoint
ALTER TABLE "subscription_payments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "subscription_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"code" varchar(64) NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text,
	"billing_cycle" "billing_cycle" DEFAULT 'MONTHLY' NOT NULL,
	"price_amount" numeric(18, 4) NOT NULL,
	"currency_code" varchar(3) DEFAULT 'INR' NOT NULL,
	"trial_days" integer DEFAULT 14 NOT NULL,
	"max_branches" integer NOT NULL,
	"max_users" integer NOT NULL,
	"max_products" integer NOT NULL,
	"max_storage_mb" integer DEFAULT 5120 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"is_public" boolean DEFAULT true NOT NULL,
	CONSTRAINT "chk_plans_price_non_negative" CHECK ("subscription_plans"."price_amount" >= 0),
	CONSTRAINT "chk_plans_trial_days_non_negative" CHECK ("subscription_plans"."trial_days" >= 0),
	CONSTRAINT "chk_plans_limits_positive" CHECK ("subscription_plans"."max_branches" >= 1 AND "subscription_plans"."max_users" >= 1 AND "subscription_plans"."max_products" >= 1 AND "subscription_plans"."max_storage_mb" >= 100),
	CONSTRAINT "chk_plans_currency_len" CHECK (char_length("subscription_plans"."currency_code") = 3)
);
--> statement-breakpoint
ALTER TABLE "subscription_plans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"status" "subscription_status" DEFAULT 'TRIAL' NOT NULL,
	"trial_starts_at" timestamp with time zone,
	"trial_ends_at" timestamp with time zone,
	"current_period_starts_at" timestamp with time zone NOT NULL,
	"current_period_ends_at" timestamp with time zone NOT NULL,
	"cancelled_at" timestamp with time zone,
	"auto_renew" boolean DEFAULT true NOT NULL,
	"max_branches_override" integer,
	"max_users_override" integer,
	"max_products_override" integer,
	CONSTRAINT "uq_subscriptions_tenant_id_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "chk_subscriptions_period_range" CHECK ("subscriptions"."current_period_ends_at" > "subscriptions"."current_period_starts_at")
);
--> statement-breakpoint
ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tenant_profiles" ADD CONSTRAINT "fk_tenant_profiles_tenant" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_settings" ADD CONSTRAINT "fk_tenant_settings_tenant" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "fk_branches_tenant" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_permissions_id_fk" FOREIGN KEY ("permission_id") REFERENCES "public"."permissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_memberships" ADD CONSTRAINT "tenant_memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_memberships" ADD CONSTRAINT "tenant_memberships_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_memberships" ADD CONSTRAINT "tenant_memberships_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_memberships" ADD CONSTRAINT "fk_tenant_memberships_tenant" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_branch_access" ADD CONSTRAINT "user_branch_access_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_branch_access" ADD CONSTRAINT "user_branch_access_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_branch_access" ADD CONSTRAINT "fk_uba_tenant_membership" FOREIGN KEY ("tenant_id","membership_id") REFERENCES "public"."tenant_memberships"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_branch_access" ADD CONSTRAINT "fk_uba_tenant_user_membership" FOREIGN KEY ("tenant_id","user_id") REFERENCES "public"."tenant_memberships"("tenant_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_branch_access" ADD CONSTRAINT "fk_uba_tenant_branch" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_features" ADD CONSTRAINT "subscription_features_plan_id_subscription_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."subscription_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "fk_subscription_payments_tenant_sub" FOREIGN KEY ("tenant_id","subscription_id") REFERENCES "public"."subscriptions"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_plan_id_subscription_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."subscription_plans"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "fk_subscriptions_tenant" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_tenant_profiles_tenant_id" ON "tenant_profiles" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "idx_tenant_profiles_gstin" ON "tenant_profiles" USING btree ("gstin");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_tenant_settings_tenant_id" ON "tenant_settings" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_tenants_code" ON "tenants" USING btree ("code");--> statement-breakpoint
CREATE INDEX "idx_tenants_status_created_at" ON "tenants" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_branches_tenant_code" ON "branches" USING btree ("tenant_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_branches_head_office_per_tenant" ON "branches" USING btree ("tenant_id") WHERE "branches"."is_head_office" = true;--> statement-breakpoint
CREATE INDEX "idx_branches_tenant_active_created" ON "branches" USING btree ("tenant_id","is_active","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_users_auth_provider_id" ON "users" USING btree ("auth_provider_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_users_email" ON "users" USING btree ("email");--> statement-breakpoint
CREATE INDEX "idx_users_status" ON "users" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_users_platform_admin" ON "users" USING btree ("is_platform_admin");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_permissions_code" ON "permissions" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_permissions_module_action" ON "permissions" USING btree ("module","action");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_role_permissions_role_perm" ON "role_permissions" USING btree ("role_id","permission_id");--> statement-breakpoint
CREATE INDEX "idx_role_permissions_tenant_role" ON "role_permissions" USING btree ("tenant_id","role_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_roles_system_code" ON "roles" USING btree ("code") WHERE "roles"."tenant_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_roles_tenant_code" ON "roles" USING btree ("tenant_id","code") WHERE "roles"."tenant_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_roles_tenant_scope" ON "roles" USING btree ("tenant_id","scope");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_tenant_memberships_tenant_user" ON "tenant_memberships" USING btree ("tenant_id","user_id");--> statement-breakpoint
CREATE INDEX "idx_tenant_memberships_user_status" ON "tenant_memberships" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "idx_tenant_memberships_tenant_role" ON "tenant_memberships" USING btree ("tenant_id","role_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_uba_tenant_membership_branch" ON "user_branch_access" USING btree ("tenant_id","membership_id","branch_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_uba_default_branch_per_membership" ON "user_branch_access" USING btree ("tenant_id","membership_id") WHERE "user_branch_access"."is_default" = true;--> statement-breakpoint
CREATE INDEX "idx_uba_tenant_user_branch" ON "user_branch_access" USING btree ("tenant_id","user_id","branch_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_subscription_features_plan_key" ON "subscription_features" USING btree ("plan_id","feature_key");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_subscription_payments_provider_ref" ON "subscription_payments" USING btree ("payment_provider","provider_reference") WHERE "subscription_payments"."provider_reference" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_subscription_payments_tenant_created" ON "subscription_payments" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_subscription_plans_code" ON "subscription_plans" USING btree ("code");--> statement-breakpoint
CREATE INDEX "idx_subscription_plans_active_public" ON "subscription_plans" USING btree ("is_active","is_public");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_subscriptions_one_active_per_tenant" ON "subscriptions" USING btree ("tenant_id") WHERE "subscriptions"."status" IN ('TRIAL', 'ACTIVE', 'PAST_DUE');--> statement-breakpoint
CREATE INDEX "idx_subscriptions_status_period_end" ON "subscriptions" USING btree ("status","current_period_ends_at");--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "tenant_profiles" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "tenant_profiles"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "tenant_profiles"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "tenant_settings" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "tenant_settings"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "tenant_settings"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "tenants_select_policy" ON "tenants" AS PERMISSIVE FOR SELECT TO public USING ((
        NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
        OR "tenants"."id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
        OR (
          NULLIF(current_setting('app.current_tenant_id', true), '')::uuid IS NULL
          AND NULLIF(current_setting('app.current_user_id', true), '')::uuid IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM tenant_memberships m
            WHERE m.tenant_id = "tenants"."id"
              AND m.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
              AND m.status = 'ACTIVE'
          )
        )
      ));--> statement-breakpoint
CREATE POLICY "tenants_insert_policy" ON "tenants" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR NULLIF(current_setting('app.current_user_id', true), '')::uuid IS NOT NULL));--> statement-breakpoint
CREATE POLICY "tenants_update_policy" ON "tenants" AS PERMISSIVE FOR UPDATE TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "tenants"."id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "tenants"."id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "tenants_delete_policy" ON "tenants" AS PERMISSIVE FOR DELETE TO public USING (NULLIF(current_setting('app.is_super_admin', true), '') = 'true');--> statement-breakpoint
CREATE POLICY "branches_select_policy" ON "branches" AS PERMISSIVE FOR SELECT TO public USING ((
        NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
        OR (
          "branches"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
          AND (
            NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
            OR EXISTS (
              SELECT 1 FROM user_branch_access uba
              WHERE uba.tenant_id = "branches"."tenant_id"
                AND uba.branch_id = "branches"."id"
                AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
            )
          )
        )
      ));--> statement-breakpoint
CREATE POLICY "branches_insert_policy" ON "branches" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "branches"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "branches_update_policy" ON "branches" AS PERMISSIVE FOR UPDATE TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "branches"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "branches"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "branches_delete_policy" ON "branches" AS PERMISSIVE FOR DELETE TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "branches"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "users_select_policy" ON "users" AS PERMISSIVE FOR SELECT TO public USING ((
        NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
        OR "users"."id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        OR EXISTS (
          SELECT 1 FROM tenant_memberships m
          WHERE m.user_id = "users"."id"
            AND m.tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
        )
      ));--> statement-breakpoint
CREATE POLICY "users_insert_policy" ON "users" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR NULLIF(current_setting('app.current_user_id', true), '')::uuid IS NOT NULL));--> statement-breakpoint
CREATE POLICY "users_update_policy" ON "users" AS PERMISSIVE FOR UPDATE TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "users"."id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "users"."id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "users_delete_policy" ON "users" AS PERMISSIVE FOR DELETE TO public USING (NULLIF(current_setting('app.is_super_admin', true), '') = 'true');--> statement-breakpoint
CREATE POLICY "permissions_select_policy" ON "permissions" AS PERMISSIVE FOR SELECT TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR NULLIF(current_setting('app.current_user_id', true), '')::uuid IS NOT NULL OR NULLIF(current_setting('app.current_tenant_id', true), '')::uuid IS NOT NULL));--> statement-breakpoint
CREATE POLICY "permissions_write_policy" ON "permissions" AS PERMISSIVE FOR ALL TO public USING (NULLIF(current_setting('app.is_super_admin', true), '') = 'true') WITH CHECK (NULLIF(current_setting('app.is_super_admin', true), '') = 'true');--> statement-breakpoint
CREATE POLICY "role_permissions_select_policy" ON "role_permissions" AS PERMISSIVE FOR SELECT TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "role_permissions"."tenant_id" IS NULL OR "role_permissions"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "role_permissions_insert_policy" ON "role_permissions" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "role_permissions"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "role_permissions_delete_policy" ON "role_permissions" AS PERMISSIVE FOR DELETE TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "role_permissions"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "roles_select_policy" ON "roles" AS PERMISSIVE FOR SELECT TO public USING ((
        NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
        OR ("roles"."tenant_id" IS NULL AND "roles"."scope" = 'TENANT')
        OR "roles"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      ));--> statement-breakpoint
CREATE POLICY "roles_write_policy" ON "roles" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((
        NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
        OR ("roles"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid AND "roles"."is_system" = false AND "roles"."scope" = 'TENANT')
      ));--> statement-breakpoint
CREATE POLICY "roles_update_policy" ON "roles" AS PERMISSIVE FOR UPDATE TO public USING ((
        NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
        OR ("roles"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid AND "roles"."is_system" = false)
      )) WITH CHECK ((
        NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
        OR ("roles"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid AND "roles"."is_system" = false)
      ));--> statement-breakpoint
CREATE POLICY "roles_delete_policy" ON "roles" AS PERMISSIVE FOR DELETE TO public USING ((
        NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
        OR ("roles"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid AND "roles"."is_system" = false)
      ));--> statement-breakpoint
CREATE POLICY "tenant_memberships_select_policy" ON "tenant_memberships" AS PERMISSIVE FOR SELECT TO public USING ((
        NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
        OR "tenant_memberships"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
        OR (NULLIF(current_setting('app.current_tenant_id', true), '')::uuid IS NULL AND "tenant_memberships"."user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid)
      ));--> statement-breakpoint
CREATE POLICY "tenant_memberships_insert_policy" ON "tenant_memberships" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((
        NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
        OR "tenant_memberships"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
        OR (NULLIF(current_setting('app.current_tenant_id', true), '')::uuid IS NULL AND "tenant_memberships"."user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid)
      ));--> statement-breakpoint
CREATE POLICY "tenant_memberships_update_policy" ON "tenant_memberships" AS PERMISSIVE FOR UPDATE TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "tenant_memberships"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "tenant_memberships"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "tenant_memberships_delete_policy" ON "tenant_memberships" AS PERMISSIVE FOR DELETE TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "tenant_memberships"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "user_branch_access" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "user_branch_access"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "user_branch_access"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "subscription_features_select_policy" ON "subscription_features" AS PERMISSIVE FOR SELECT TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR NULLIF(current_setting('app.current_user_id', true), '')::uuid IS NOT NULL OR NULLIF(current_setting('app.current_tenant_id', true), '')::uuid IS NOT NULL));--> statement-breakpoint
CREATE POLICY "subscription_features_write_policy" ON "subscription_features" AS PERMISSIVE FOR ALL TO public USING (NULLIF(current_setting('app.is_super_admin', true), '') = 'true') WITH CHECK (NULLIF(current_setting('app.is_super_admin', true), '') = 'true');--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "subscription_payments" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "subscription_payments"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "subscription_payments"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "subscription_plans_select_policy" ON "subscription_plans" AS PERMISSIVE FOR SELECT TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "subscription_plans"."is_active" = true));--> statement-breakpoint
CREATE POLICY "subscription_plans_write_policy" ON "subscription_plans" AS PERMISSIVE FOR ALL TO public USING (NULLIF(current_setting('app.is_super_admin', true), '') = 'true') WITH CHECK (NULLIF(current_setting('app.is_super_admin', true), '') = 'true');--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "subscriptions" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "subscriptions"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "subscriptions"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));