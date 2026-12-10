-- Enforce Row Level Security even for table owners on Phase 5A tables
ALTER TABLE "metal_types" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "purity_masters" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "product_categories" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "products" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "product_variants" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "product_images" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "product_barcodes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "gold_rates" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "silver_rates" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "warehouses" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "branch_inventory" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "inventory_movements" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "stock_transfers" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "stock_transfer_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "stock_adjustments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "stock_audits" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- Automatic updated_at triggers
CREATE TRIGGER trg_metal_types_set_updated_at BEFORE UPDATE ON "metal_types" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_purity_masters_set_updated_at BEFORE UPDATE ON "purity_masters" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_product_categories_set_updated_at BEFORE UPDATE ON "product_categories" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_products_set_updated_at BEFORE UPDATE ON "products" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_product_variants_set_updated_at BEFORE UPDATE ON "product_variants" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_product_images_set_updated_at BEFORE UPDATE ON "product_images" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_product_barcodes_set_updated_at BEFORE UPDATE ON "product_barcodes" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_gold_rates_set_updated_at BEFORE UPDATE ON "gold_rates" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_silver_rates_set_updated_at BEFORE UPDATE ON "silver_rates" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_warehouses_set_updated_at BEFORE UPDATE ON "warehouses" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_branch_inventory_set_updated_at BEFORE UPDATE ON "branch_inventory" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_inventory_movements_set_updated_at BEFORE UPDATE ON "inventory_movements" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_stock_transfers_set_updated_at BEFORE UPDATE ON "stock_transfers" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_stock_transfer_items_set_updated_at BEFORE UPDATE ON "stock_transfer_items" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_stock_adjustments_set_updated_at BEFORE UPDATE ON "stock_adjustments" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint
CREATE TRIGGER trg_stock_audits_set_updated_at BEFORE UPDATE ON "stock_audits" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();--> statement-breakpoint

-- Enforce append-only immutability on inventory_movements ledger
CREATE OR REPLACE FUNCTION public.prevent_inventory_movement_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'inventory_movements is an immutable ledger and cannot be updated or deleted';
END;
$$;--> statement-breakpoint

CREATE TRIGGER trg_inventory_movements_immutable
BEFORE UPDATE OR DELETE ON "inventory_movements"
FOR EACH ROW
EXECUTE FUNCTION public.prevent_inventory_movement_mutation();
