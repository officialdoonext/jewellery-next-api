-- Enforce Row Level Security even for table owners on Phase 5B tables
ALTER TABLE "customer_groups" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "customers" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "customer_addresses" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "customer_documents" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "invoice_sequences" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "quotations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "quotation_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "orders" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "order_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "invoices" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "invoice_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "invoice_payments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "payment_transactions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sales_returns" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sales_return_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "exchanges" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "refunds" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- Automatic updated_at triggers
CREATE TRIGGER trg_customer_groups_set_updated_at BEFORE UPDATE ON "customer_groups" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_customers_set_updated_at BEFORE UPDATE ON "customers" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_customer_addresses_set_updated_at BEFORE UPDATE ON "customer_addresses" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_customer_documents_set_updated_at BEFORE UPDATE ON "customer_documents" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_invoice_sequences_set_updated_at BEFORE UPDATE ON "invoice_sequences" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_quotations_set_updated_at BEFORE UPDATE ON "quotations" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_quotation_items_set_updated_at BEFORE UPDATE ON "quotation_items" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_orders_set_updated_at BEFORE UPDATE ON "orders" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_order_items_set_updated_at BEFORE UPDATE ON "order_items" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_invoices_set_updated_at BEFORE UPDATE ON "invoices" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_invoice_items_set_updated_at BEFORE UPDATE ON "invoice_items" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_invoice_payments_set_updated_at BEFORE UPDATE ON "invoice_payments" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_payment_transactions_set_updated_at BEFORE UPDATE ON "payment_transactions" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_sales_returns_set_updated_at BEFORE UPDATE ON "sales_returns" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_sales_return_items_set_updated_at BEFORE UPDATE ON "sales_return_items" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_exchanges_set_updated_at BEFORE UPDATE ON "exchanges" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_refunds_set_updated_at BEFORE UPDATE ON "refunds" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint

-- Append-only immutability on payment_transactions ledger
CREATE OR REPLACE FUNCTION public.prevent_payment_transaction_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'payment_transactions is an append-only immutable ledger and cannot be updated or deleted';
END;
$$;--> statement-breakpoint

CREATE TRIGGER trg_payment_transactions_immutable
BEFORE UPDATE OR DELETE ON "payment_transactions"
FOR EACH ROW
EXECUTE FUNCTION public.prevent_payment_transaction_mutation();--> statement-breakpoint

-- Prevent permanent deletion of financial documents (use cancellation or reversal records)
CREATE OR REPLACE FUNCTION public.prevent_financial_record_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Financial records in % cannot be permanently deleted; use cancellation or reversal entries', TG_TABLE_NAME;
END;
$$;--> statement-breakpoint

CREATE TRIGGER trg_invoices_prevent_delete BEFORE DELETE ON "invoices" FOR EACH ROW EXECUTE FUNCTION public.prevent_financial_record_delete();--> statement-breakpoint
CREATE TRIGGER trg_invoice_payments_prevent_delete BEFORE DELETE ON "invoice_payments" FOR EACH ROW EXECUTE FUNCTION public.prevent_financial_record_delete();--> statement-breakpoint
CREATE TRIGGER trg_sales_returns_prevent_delete BEFORE DELETE ON "sales_returns" FOR EACH ROW EXECUTE FUNCTION public.prevent_financial_record_delete();--> statement-breakpoint
CREATE TRIGGER trg_exchanges_prevent_delete BEFORE DELETE ON "exchanges" FOR EACH ROW EXECUTE FUNCTION public.prevent_financial_record_delete();--> statement-breakpoint
CREATE TRIGGER trg_refunds_prevent_delete BEFORE DELETE ON "refunds" FOR EACH ROW EXECUTE FUNCTION public.prevent_financial_record_delete();--> statement-breakpoint

-- Protect confirmed invoice financial totals & identity fields from post-confirmation tampering
CREATE OR REPLACE FUNCTION public.prevent_confirmed_invoice_tamper()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status <> 'DRAFT' AND (
    NEW.invoice_number IS DISTINCT FROM OLD.invoice_number
    OR NEW.branch_id IS DISTINCT FROM OLD.branch_id
    OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
    OR NEW.grand_total IS DISTINCT FROM OLD.grand_total
    OR NEW.taxable_amount IS DISTINCT FROM OLD.taxable_amount
    OR NEW.tax_amount IS DISTINCT FROM OLD.tax_amount
    OR NEW.discount_amount IS DISTINCT FROM OLD.discount_amount
  ) THEN
    RAISE EXCEPTION 'Confirmed invoice financial fields are immutable';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint

CREATE TRIGGER trg_invoices_prevent_confirmed_tamper
BEFORE UPDATE ON "invoices"
FOR EACH ROW
EXECUTE FUNCTION public.prevent_confirmed_invoice_tamper();
