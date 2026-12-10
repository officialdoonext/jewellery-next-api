-- Enforce Row Level Security even for table owners on Phase 4 tables
ALTER TABLE "platform_admins" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "platform_usage_snapshots" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "support_tickets" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "support_ticket_messages" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "support_access_grants" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "subscription_invoices" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_webhook_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- Automatic updated_at triggers
CREATE TRIGGER trg_platform_admins_set_updated_at BEFORE UPDATE ON "platform_admins" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_platform_usage_snapshots_set_updated_at BEFORE UPDATE ON "platform_usage_snapshots" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_support_tickets_set_updated_at BEFORE UPDATE ON "support_tickets" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_support_ticket_messages_set_updated_at BEFORE UPDATE ON "support_ticket_messages" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_support_access_grants_set_updated_at BEFORE UPDATE ON "support_access_grants" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_subscription_invoices_set_updated_at BEFORE UPDATE ON "subscription_invoices" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_billing_webhook_events_set_updated_at BEFORE UPDATE ON "billing_webhook_events" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint

-- Enforce audit_logs immutability (append-only)
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs are immutable and cannot be updated or deleted';
END;
$$;--> statement-breakpoint

CREATE TRIGGER trg_audit_logs_immutable
BEFORE UPDATE OR DELETE ON "audit_logs"
FOR EACH ROW
EXECUTE FUNCTION public.prevent_audit_log_mutation();--> statement-breakpoint

-- Enforce PLATFORM role scope on platform_admins
CREATE OR REPLACE FUNCTION public.enforce_platform_admin_role_scope()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_role_scope text;
BEGIN
  SELECT scope::text INTO v_role_scope FROM public.roles WHERE id = NEW.role_id;
  IF NOT FOUND OR v_role_scope <> 'PLATFORM' THEN
    RAISE EXCEPTION 'platform_admins requires a valid PLATFORM-scoped role';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint

CREATE TRIGGER trg_platform_admins_role_scope
BEFORE INSERT OR UPDATE OF role_id ON "platform_admins"
FOR EACH ROW
EXECUTE FUNCTION public.enforce_platform_admin_role_scope();
