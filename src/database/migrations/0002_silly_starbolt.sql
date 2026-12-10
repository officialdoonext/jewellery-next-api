CREATE TYPE "public"."invitation_status" AS ENUM('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED');--> statement-breakpoint
CREATE TYPE "public"."login_event_type" AS ENUM('REGISTER', 'LOGIN_SUCCESS', 'LOGIN_FAILED', 'LOGOUT', 'TOKEN_REFRESH', 'MFA_ENROLLED', 'MFA_VERIFIED', 'PASSWORD_RESET_REQUESTED', 'PASSWORD_RESET_COMPLETED', 'SESSION_REVOKED');--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid,
	"branch_id" uuid,
	"actor_user_id" uuid,
	"action" varchar(120) NOT NULL,
	"resource_type" varchar(64) NOT NULL,
	"resource_id" varchar(128),
	"request_id" varchar(64),
	"ip_address" varchar(64),
	"user_agent" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "employee_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"email" varchar(255) NOT NULL,
	"full_name" varchar(150),
	"mobile_number" varchar(32),
	"role_id" uuid NOT NULL,
	"has_all_branch_access" boolean DEFAULT false NOT NULL,
	"branch_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"token_hash" varchar(128) NOT NULL,
	"status" "invitation_status" DEFAULT 'PENDING' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"invited_by" uuid NOT NULL,
	"accepted_by_user_id" uuid,
	"accepted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revoked_by" uuid
);
--> statement-breakpoint
ALTER TABLE "employee_invitations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "login_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid,
	"email" varchar(255) NOT NULL,
	"tenant_id" uuid,
	"event_type" "login_event_type" NOT NULL,
	"ip_address" varchar(64),
	"user_agent" text,
	"failure_reason" text
);
--> statement-breakpoint
ALTER TABLE "login_history" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "user_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"auth_session_id" varchar(128) NOT NULL,
	"aal_level" varchar(16) DEFAULT 'aal1' NOT NULL,
	"ip_address" varchar(64),
	"user_agent" text,
	"is_revoked" boolean DEFAULT false NOT NULL,
	"revoked_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "business_type" varchar(64) DEFAULT 'RETAIL' NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "owner_name" varchar(150);--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "manager_user_id" uuid;--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "opening_date" date;--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "invoice_prefix" varchar(16) DEFAULT 'INV' NOT NULL;--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "is_warehouse" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "warehouse_config" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_invitations" ADD CONSTRAINT "employee_invitations_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_invitations" ADD CONSTRAINT "employee_invitations_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_invitations" ADD CONSTRAINT "employee_invitations_accepted_by_user_id_users_id_fk" FOREIGN KEY ("accepted_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_invitations" ADD CONSTRAINT "employee_invitations_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_invitations" ADD CONSTRAINT "fk_employee_invitations_tenant" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "login_history" ADD CONSTRAINT "login_history_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "login_history" ADD CONSTRAINT "login_history_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_audit_logs_tenant_created" ON "audit_logs" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_audit_logs_actor_created" ON "audit_logs" USING btree ("actor_user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_audit_logs_resource" ON "audit_logs" USING btree ("resource_type","resource_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_employee_invitations_token_hash" ON "employee_invitations" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_employee_invitations_pending_email" ON "employee_invitations" USING btree ("tenant_id","email") WHERE "employee_invitations"."status" = 'PENDING';--> statement-breakpoint
CREATE INDEX "idx_employee_invitations_tenant_status" ON "employee_invitations" USING btree ("tenant_id","status","created_at");--> statement-breakpoint
CREATE INDEX "idx_login_history_user_created" ON "login_history" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_login_history_email_created" ON "login_history" USING btree ("email","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_user_sessions_user_auth_session" ON "user_sessions" USING btree ("user_id","auth_session_id");--> statement-breakpoint
CREATE INDEX "idx_user_sessions_user_active" ON "user_sessions" USING btree ("user_id","is_revoked","expires_at");--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "branches_manager_user_id_users_id_fk" FOREIGN KEY ("manager_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "audit_logs_select_policy" ON "audit_logs" AS PERMISSIVE FOR SELECT TO public USING ((
        NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
        OR "audit_logs"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
        OR ("audit_logs"."tenant_id" IS NULL AND "audit_logs"."actor_user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid)
      ));--> statement-breakpoint
CREATE POLICY "audit_logs_insert_policy" ON "audit_logs" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((
        NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
        OR "audit_logs"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
        OR ("audit_logs"."tenant_id" IS NULL AND ("audit_logs"."actor_user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid OR NULLIF(current_setting('app.current_user_id', true), '')::uuid IS NOT NULL OR "audit_logs"."actor_user_id" IS NULL))
      ));--> statement-breakpoint
CREATE POLICY "employee_invitations_select_policy" ON "employee_invitations" AS PERMISSIVE FOR SELECT TO public USING ((
        NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
        OR "employee_invitations"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
        OR (
          NULLIF(current_setting('app.current_tenant_id', true), '')::uuid IS NULL
          AND NULLIF(current_setting('app.current_user_id', true), '')::uuid IS NOT NULL
          AND "employee_invitations"."token_hash" = NULLIF(current_setting('app.invitation_token_hash', true), '')
        )
      ));--> statement-breakpoint
CREATE POLICY "employee_invitations_insert_policy" ON "employee_invitations" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "employee_invitations"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "employee_invitations_update_policy" ON "employee_invitations" AS PERMISSIVE FOR UPDATE TO public USING ((
        NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
        OR "employee_invitations"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
        OR (
          NULLIF(current_setting('app.current_tenant_id', true), '')::uuid IS NULL
          AND NULLIF(current_setting('app.current_user_id', true), '')::uuid IS NOT NULL
          AND "employee_invitations"."token_hash" = NULLIF(current_setting('app.invitation_token_hash', true), '')
        )
      )) WITH CHECK ((
        NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
        OR "employee_invitations"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
        OR (
          NULLIF(current_setting('app.current_tenant_id', true), '')::uuid IS NULL
          AND NULLIF(current_setting('app.current_user_id', true), '')::uuid IS NOT NULL
          AND "employee_invitations"."token_hash" = NULLIF(current_setting('app.invitation_token_hash', true), '')
        )
      ));--> statement-breakpoint
CREATE POLICY "employee_invitations_delete_policy" ON "employee_invitations" AS PERMISSIVE FOR DELETE TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "employee_invitations"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "login_history_select_policy" ON "login_history" AS PERMISSIVE FOR SELECT TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "login_history"."user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "login_history_insert_policy" ON "login_history" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "login_history"."user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid OR "login_history"."user_id" IS NULL OR NULLIF(current_setting('app.current_user_id', true), '')::uuid IS NOT NULL));--> statement-breakpoint
CREATE POLICY "user_sessions_select_policy" ON "user_sessions" AS PERMISSIVE FOR SELECT TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "user_sessions"."user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "user_sessions_insert_policy" ON "user_sessions" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "user_sessions"."user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid OR NULLIF(current_setting('app.current_user_id', true), '')::uuid IS NOT NULL));--> statement-breakpoint
CREATE POLICY "user_sessions_update_policy" ON "user_sessions" AS PERMISSIVE FOR UPDATE TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "user_sessions"."user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid OR NULLIF(current_setting('app.current_tenant_id', true), '')::uuid IS NOT NULL)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "user_sessions"."user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid OR NULLIF(current_setting('app.current_tenant_id', true), '')::uuid IS NOT NULL));--> statement-breakpoint
CREATE POLICY "user_sessions_delete_policy" ON "user_sessions" AS PERMISSIVE FOR DELETE TO public USING (NULLIF(current_setting('app.is_super_admin', true), '') = 'true');