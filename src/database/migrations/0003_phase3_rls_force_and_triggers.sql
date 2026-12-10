-- Enforce Row Level Security even for table owners on Phase 3 tables
ALTER TABLE "user_sessions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "login_history" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "employee_invitations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- Automatic updated_at triggers
CREATE TRIGGER trg_user_sessions_set_updated_at BEFORE UPDATE ON "user_sessions" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_login_history_set_updated_at BEFORE UPDATE ON "login_history" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_audit_logs_set_updated_at BEFORE UPDATE ON "audit_logs" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_employee_invitations_set_updated_at BEFORE UPDATE ON "employee_invitations" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint

-- Prevent assigning PLATFORM or cross-tenant custom roles via employee invitations
CREATE TRIGGER trg_employee_invitations_role_scope
BEFORE INSERT OR UPDATE OF role_id, tenant_id ON "employee_invitations"
FOR EACH ROW
EXECUTE FUNCTION public.enforce_membership_role_tenant();
