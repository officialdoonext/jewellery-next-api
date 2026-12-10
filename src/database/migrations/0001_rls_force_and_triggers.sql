-- Enforce Row Level Security even for table owners
ALTER TABLE "tenants" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tenant_profiles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tenant_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "branches" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "users" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "roles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "permissions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "role_permissions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tenant_memberships" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_branch_access" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "subscription_plans" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "subscription_features" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "subscriptions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "subscription_payments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- Automatic updated_at maintenance
CREATE OR REPLACE FUNCTION public.set_updated_at_timestamp()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;--> statement-breakpoint

CREATE TRIGGER trg_tenants_set_updated_at BEFORE UPDATE ON "tenants" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_tenant_profiles_set_updated_at BEFORE UPDATE ON "tenant_profiles" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_tenant_settings_set_updated_at BEFORE UPDATE ON "tenant_settings" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_branches_set_updated_at BEFORE UPDATE ON "branches" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_users_set_updated_at BEFORE UPDATE ON "users" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_roles_set_updated_at BEFORE UPDATE ON "roles" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_permissions_set_updated_at BEFORE UPDATE ON "permissions" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_role_permissions_set_updated_at BEFORE UPDATE ON "role_permissions" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_tenant_memberships_set_updated_at BEFORE UPDATE ON "tenant_memberships" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_user_branch_access_set_updated_at BEFORE UPDATE ON "user_branch_access" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_subscription_plans_set_updated_at BEFORE UPDATE ON "subscription_plans" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_subscription_features_set_updated_at BEFORE UPDATE ON "subscription_features" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_subscriptions_set_updated_at BEFORE UPDATE ON "subscriptions" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_subscription_payments_set_updated_at BEFORE UPDATE ON "subscription_payments" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint

-- Prevent assigning a platform role or another tenant's custom role to a tenant membership
CREATE OR REPLACE FUNCTION public.enforce_membership_role_tenant()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_role_tenant_id uuid;
  v_role_scope text;
BEGIN
  SELECT tenant_id, scope::text
  INTO v_role_tenant_id, v_role_scope
  FROM public.roles
  WHERE id = NEW.role_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Referenced role % does not exist', NEW.role_id;
  END IF;

  IF v_role_scope <> 'TENANT' THEN
    RAISE EXCEPTION 'Role % has scope % and cannot be assigned as a tenant membership role', NEW.role_id, v_role_scope;
  END IF;

  IF v_role_tenant_id IS NOT NULL AND v_role_tenant_id <> NEW.tenant_id THEN
    RAISE EXCEPTION 'Cross-tenant role assignment forbidden: role % belongs to tenant %, membership belongs to tenant %', NEW.role_id, v_role_tenant_id, NEW.tenant_id;
  END IF;

  RETURN NEW;
END;
$$;--> statement-breakpoint

CREATE TRIGGER trg_tenant_memberships_role_scope
BEFORE INSERT OR UPDATE OF role_id, tenant_id ON "tenant_memberships"
FOR EACH ROW
EXECUTE FUNCTION public.enforce_membership_role_tenant();
