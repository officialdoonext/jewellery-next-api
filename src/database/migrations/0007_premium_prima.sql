CREATE TYPE "public"."barcode_format" AS ENUM('CODE128', 'EAN13', 'QR', 'CUSTOM');--> statement-breakpoint
CREATE TYPE "public"."barcode_status" AS ENUM('ACTIVE', 'REPLACED', 'VOID', 'SOLD');--> statement-breakpoint
CREATE TYPE "public"."category_status" AS ENUM('ACTIVE', 'ARCHIVED');--> statement-breakpoint
CREATE TYPE "public"."inventory_movement_type" AS ENUM('OPENING', 'INWARD', 'OUTWARD', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'RESERVATION', 'RELEASE_RESERVATION', 'TRANSFER_OUT', 'TRANSFER_IN', 'AUDIT_ADJUSTMENT');--> statement-breakpoint
CREATE TYPE "public"."making_charge_type" AS ENUM('PER_GRAM', 'PERCENTAGE', 'FIXED');--> statement-breakpoint
CREATE TYPE "public"."pricing_method" AS ENUM('WEIGHT_BASED', 'FIXED_MRP', 'STONE_PLUS_METAL', 'RATE_ON_WEIGHT');--> statement-breakpoint
CREATE TYPE "public"."product_status" AS ENUM('DRAFT', 'ACTIVE', 'ARCHIVED', 'DISCONTINUED');--> statement-breakpoint
CREATE TYPE "public"."rate_status" AS ENUM('PENDING_APPROVAL', 'APPROVED', 'SUPERSEDED');--> statement-breakpoint
CREATE TYPE "public"."stock_adjustment_status" AS ENUM('PENDING_APPROVAL', 'APPROVED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."stock_adjustment_type" AS ENUM('INCREASE', 'DECREASE');--> statement-breakpoint
CREATE TYPE "public"."stock_audit_status" AS ENUM('IN_PROGRESS', 'COMPLETED', 'APPROVED');--> statement-breakpoint
CREATE TYPE "public"."stock_transfer_status" AS ENUM('REQUESTED', 'APPROVED', 'DISPATCHED', 'IN_TRANSIT', 'RECEIVED', 'REJECTED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."warehouse_type" AS ENUM('VAULT', 'SHOWROOM_SAFE', 'MAIN_STORAGE', 'TRANSIT');--> statement-breakpoint
CREATE TABLE "metal_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"code" varchar(32) NOT NULL,
	"name" varchar(100) NOT NULL,
	"symbol" varchar(16),
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "uq_metal_types_tenant_id_id" UNIQUE("tenant_id","id")
);
--> statement-breakpoint
ALTER TABLE "metal_types" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "product_barcodes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"variant_id" uuid,
	"branch_id" uuid,
	"barcode" varchar(64) NOT NULL,
	"barcode_format" "barcode_format" DEFAULT 'CODE128' NOT NULL,
	"status" "barcode_status" DEFAULT 'ACTIVE' NOT NULL,
	"replaced_by_barcode_id" uuid,
	"replacement_reason" text,
	"replaced_at" timestamp with time zone,
	"replaced_by_user_id" uuid,
	"assigned_by_user_id" uuid,
	"print_payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "uq_product_barcodes_tenant_id_id" UNIQUE("tenant_id","id")
);
--> statement-breakpoint
ALTER TABLE "product_barcodes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "product_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"parent_id" uuid,
	"code" varchar(64) NOT NULL,
	"name" varchar(150) NOT NULL,
	"description" text,
	"hsn_code" varchar(16),
	"default_gst_rate" numeric(8, 4) DEFAULT '3.0000' NOT NULL,
	"status" "category_status" DEFAULT 'ACTIVE' NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "uq_product_categories_tenant_id_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "chk_product_categories_gst_non_neg" CHECK ("product_categories"."default_gst_rate" >= 0)
);
--> statement-breakpoint
ALTER TABLE "product_categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "product_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"storage_key" varchar(512) NOT NULL,
	"content_type" varchar(64) NOT NULL,
	"size_bytes" integer NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "chk_product_images_size_pos" CHECK ("product_images"."size_bytes" > 0)
);
--> statement-breakpoint
ALTER TABLE "product_images" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "product_variants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"variant_code" varchar(64) NOT NULL,
	"sku" varchar(64) NOT NULL,
	"size" varchar(32),
	"length" varchar(32),
	"finish" varchar(64),
	"gross_weight" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"stone_weight" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"net_weight" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"making_charges" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"selling_price" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "uq_product_variants_tenant_id_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "chk_product_variants_weights" CHECK ("product_variants"."gross_weight" >= 0 AND "product_variants"."stone_weight" >= 0 AND "product_variants"."net_weight" >= 0 AND "product_variants"."stone_weight" <= "product_variants"."gross_weight")
);
--> statement-breakpoint
ALTER TABLE "product_variants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"metal_type_id" uuid NOT NULL,
	"purity_id" uuid NOT NULL,
	"name" varchar(200) NOT NULL,
	"product_code" varchar(64) NOT NULL,
	"sku" varchar(64) NOT NULL,
	"primary_barcode" varchar(64),
	"pricing_method" "pricing_method" DEFAULT 'WEIGHT_BASED' NOT NULL,
	"making_charge_type" "making_charge_type" DEFAULT 'PERCENTAGE' NOT NULL,
	"making_charges" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"wastage_percent" numeric(8, 4) DEFAULT '0.0000' NOT NULL,
	"gross_weight" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"stone_weight" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"net_weight" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"stone_details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"hsn_code" varchar(16) DEFAULT '7113' NOT NULL,
	"gst_rate" numeric(8, 4) DEFAULT '3.0000' NOT NULL,
	"supplier_id" uuid,
	"supplier_name" varchar(150),
	"purchase_cost" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"selling_price" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"is_serialized" boolean DEFAULT false NOT NULL,
	"reorder_level" integer DEFAULT 0 NOT NULL,
	"status" "product_status" DEFAULT 'ACTIVE' NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "uq_products_tenant_id_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "chk_products_weights" CHECK ("products"."gross_weight" >= 0 AND "products"."stone_weight" >= 0 AND "products"."net_weight" >= 0 AND "products"."stone_weight" <= "products"."gross_weight"),
	CONSTRAINT "chk_products_financials" CHECK ("products"."making_charges" >= 0 AND "products"."wastage_percent" >= 0 AND "products"."gst_rate" >= 0 AND "products"."purchase_cost" >= 0 AND "products"."selling_price" >= 0)
);
--> statement-breakpoint
ALTER TABLE "products" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "purity_masters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"metal_type_id" uuid NOT NULL,
	"code" varchar(32) NOT NULL,
	"name" varchar(100) NOT NULL,
	"karat" numeric(6, 2),
	"fineness_percent" numeric(8, 4) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "uq_purity_masters_tenant_id_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "chk_purity_fineness_range" CHECK ("purity_masters"."fineness_percent" > 0 AND "purity_masters"."fineness_percent" <= 100)
);
--> statement-breakpoint
ALTER TABLE "purity_masters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "branch_inventory" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"warehouse_id" uuid,
	"product_id" uuid NOT NULL,
	"variant_id" uuid,
	"quantity_on_hand" integer DEFAULT 0 NOT NULL,
	"quantity_reserved" integer DEFAULT 0 NOT NULL,
	"weight_on_hand" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"weight_reserved" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"min_stock_level" integer DEFAULT 0 NOT NULL,
	"last_movement_at" timestamp with time zone,
	CONSTRAINT "chk_branch_inventory_balances" CHECK ("branch_inventory"."quantity_on_hand" >= 0 AND "branch_inventory"."quantity_reserved" >= 0 AND "branch_inventory"."quantity_reserved" <= "branch_inventory"."quantity_on_hand" AND "branch_inventory"."weight_on_hand" >= 0 AND "branch_inventory"."weight_reserved" >= 0 AND "branch_inventory"."weight_reserved" <= "branch_inventory"."weight_on_hand")
);
--> statement-breakpoint
ALTER TABLE "branch_inventory" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "gold_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid,
	"purity_id" uuid NOT NULL,
	"rate_date" date NOT NULL,
	"effective_from" timestamp with time zone DEFAULT now() NOT NULL,
	"rate_per_gram" numeric(18, 4) NOT NULL,
	"status" "rate_status" DEFAULT 'PENDING_APPROVAL' NOT NULL,
	"created_by" uuid NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	CONSTRAINT "chk_gold_rates_positive" CHECK ("gold_rates"."rate_per_gram" > 0)
);
--> statement-breakpoint
ALTER TABLE "gold_rates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "inventory_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"warehouse_id" uuid,
	"product_id" uuid NOT NULL,
	"variant_id" uuid,
	"movement_type" "inventory_movement_type" NOT NULL,
	"quantity_delta" integer NOT NULL,
	"weight_delta" numeric(12, 4) NOT NULL,
	"balance_quantity_after" integer NOT NULL,
	"balance_weight_after" numeric(12, 4) NOT NULL,
	"reference_type" varchar(64),
	"reference_id" uuid,
	"idempotency_key" varchar(128),
	"notes" text,
	"performed_by" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inventory_movements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "silver_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid,
	"purity_id" uuid NOT NULL,
	"rate_date" date NOT NULL,
	"effective_from" timestamp with time zone DEFAULT now() NOT NULL,
	"rate_per_gram" numeric(18, 4) NOT NULL,
	"status" "rate_status" DEFAULT 'PENDING_APPROVAL' NOT NULL,
	"created_by" uuid NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	CONSTRAINT "chk_silver_rates_positive" CHECK ("silver_rates"."rate_per_gram" > 0)
);
--> statement-breakpoint
ALTER TABLE "silver_rates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "stock_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"adjustment_number" varchar(64) NOT NULL,
	"product_id" uuid NOT NULL,
	"variant_id" uuid,
	"adjustment_type" "stock_adjustment_type" NOT NULL,
	"quantity" integer NOT NULL,
	"weight_grams" numeric(12, 4) NOT NULL,
	"reason" text NOT NULL,
	"status" "stock_adjustment_status" DEFAULT 'PENDING_APPROVAL' NOT NULL,
	"idempotency_key" varchar(128),
	"requested_by" uuid NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"rejection_reason" text,
	CONSTRAINT "chk_stock_adjustments_positive" CHECK ("stock_adjustments"."quantity" > 0 AND "stock_adjustments"."weight_grams" >= 0)
);
--> statement-breakpoint
ALTER TABLE "stock_adjustments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "stock_audits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"audit_number" varchar(64) NOT NULL,
	"warehouse_id" uuid,
	"status" "stock_audit_status" DEFAULT 'IN_PROGRESS' NOT NULL,
	"expected_total_qty" integer DEFAULT 0 NOT NULL,
	"counted_total_qty" integer DEFAULT 0 NOT NULL,
	"variance_qty" integer DEFAULT 0 NOT NULL,
	"expected_total_weight" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"counted_total_weight" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"variance_weight" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"items_summary" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"conducted_by" uuid NOT NULL,
	"approved_by" uuid,
	"completed_at" timestamp with time zone,
	"approved_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "stock_audits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "stock_transfer_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"transfer_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"variant_id" uuid,
	"barcode_id" uuid,
	"requested_quantity" integer NOT NULL,
	"dispatched_quantity" integer DEFAULT 0 NOT NULL,
	"received_quantity" integer DEFAULT 0 NOT NULL,
	"weight_grams" numeric(12, 4) NOT NULL,
	CONSTRAINT "chk_stock_transfer_items_positive" CHECK ("stock_transfer_items"."requested_quantity" > 0 AND "stock_transfer_items"."dispatched_quantity" >= 0 AND "stock_transfer_items"."received_quantity" >= 0 AND "stock_transfer_items"."weight_grams" >= 0)
);
--> statement-breakpoint
ALTER TABLE "stock_transfer_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "stock_transfers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"transfer_number" varchar(64) NOT NULL,
	"from_branch_id" uuid NOT NULL,
	"to_branch_id" uuid NOT NULL,
	"status" "stock_transfer_status" DEFAULT 'REQUESTED' NOT NULL,
	"idempotency_key" varchar(128),
	"notes" text,
	"requested_by" uuid NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"dispatched_by" uuid,
	"dispatched_at" timestamp with time zone,
	"received_by" uuid,
	"received_at" timestamp with time zone,
	"rejected_by" uuid,
	"rejected_at" timestamp with time zone,
	"rejection_reason" text,
	"cancelled_by" uuid,
	"cancelled_at" timestamp with time zone,
	CONSTRAINT "uq_stock_transfers_tenant_id_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "chk_stock_transfers_distinct_branches" CHECK ("stock_transfers"."from_branch_id" <> "stock_transfers"."to_branch_id")
);
--> statement-breakpoint
ALTER TABLE "stock_transfers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "warehouses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"code" varchar(32) NOT NULL,
	"name" varchar(150) NOT NULL,
	"warehouse_type" "warehouse_type" DEFAULT 'MAIN_STORAGE' NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"security_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "uq_warehouses_tenant_id_id" UNIQUE("tenant_id","id")
);
--> statement-breakpoint
ALTER TABLE "warehouses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "metal_types" ADD CONSTRAINT "fk_metal_types_tenant" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_barcodes" ADD CONSTRAINT "product_barcodes_replaced_by_user_id_users_id_fk" FOREIGN KEY ("replaced_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_barcodes" ADD CONSTRAINT "product_barcodes_assigned_by_user_id_users_id_fk" FOREIGN KEY ("assigned_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_barcodes" ADD CONSTRAINT "fk_product_barcodes_tenant_product" FOREIGN KEY ("tenant_id","product_id") REFERENCES "public"."products"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_barcodes" ADD CONSTRAINT "fk_product_barcodes_tenant_variant" FOREIGN KEY ("tenant_id","variant_id") REFERENCES "public"."product_variants"("tenant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_barcodes" ADD CONSTRAINT "fk_product_barcodes_tenant_branch" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_categories" ADD CONSTRAINT "fk_product_categories_tenant" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_categories" ADD CONSTRAINT "fk_product_categories_parent" FOREIGN KEY ("tenant_id","parent_id") REFERENCES "public"."product_categories"("tenant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_images" ADD CONSTRAINT "fk_product_images_tenant_product" FOREIGN KEY ("tenant_id","product_id") REFERENCES "public"."products"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_variants" ADD CONSTRAINT "fk_product_variants_tenant_product" FOREIGN KEY ("tenant_id","product_id") REFERENCES "public"."products"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "fk_products_tenant_category" FOREIGN KEY ("tenant_id","category_id") REFERENCES "public"."product_categories"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "fk_products_tenant_metal" FOREIGN KEY ("tenant_id","metal_type_id") REFERENCES "public"."metal_types"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "fk_products_tenant_purity" FOREIGN KEY ("tenant_id","purity_id") REFERENCES "public"."purity_masters"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purity_masters" ADD CONSTRAINT "fk_purity_masters_tenant_metal" FOREIGN KEY ("tenant_id","metal_type_id") REFERENCES "public"."metal_types"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_inventory" ADD CONSTRAINT "fk_branch_inventory_tenant_branch" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_inventory" ADD CONSTRAINT "fk_branch_inventory_tenant_warehouse" FOREIGN KEY ("tenant_id","warehouse_id") REFERENCES "public"."warehouses"("tenant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_inventory" ADD CONSTRAINT "fk_branch_inventory_tenant_product" FOREIGN KEY ("tenant_id","product_id") REFERENCES "public"."products"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_inventory" ADD CONSTRAINT "fk_branch_inventory_tenant_variant" FOREIGN KEY ("tenant_id","variant_id") REFERENCES "public"."product_variants"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gold_rates" ADD CONSTRAINT "gold_rates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gold_rates" ADD CONSTRAINT "gold_rates_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gold_rates" ADD CONSTRAINT "fk_gold_rates_tenant_branch" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gold_rates" ADD CONSTRAINT "fk_gold_rates_tenant_purity" FOREIGN KEY ("tenant_id","purity_id") REFERENCES "public"."purity_masters"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_performed_by_users_id_fk" FOREIGN KEY ("performed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "fk_inv_movements_tenant_branch" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "fk_inv_movements_tenant_product" FOREIGN KEY ("tenant_id","product_id") REFERENCES "public"."products"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "fk_inv_movements_tenant_variant" FOREIGN KEY ("tenant_id","variant_id") REFERENCES "public"."product_variants"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "silver_rates" ADD CONSTRAINT "silver_rates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "silver_rates" ADD CONSTRAINT "silver_rates_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "silver_rates" ADD CONSTRAINT "fk_silver_rates_tenant_branch" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "silver_rates" ADD CONSTRAINT "fk_silver_rates_tenant_purity" FOREIGN KEY ("tenant_id","purity_id") REFERENCES "public"."purity_masters"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "fk_stock_adjustments_branch" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "fk_stock_adjustments_product" FOREIGN KEY ("tenant_id","product_id") REFERENCES "public"."products"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_audits" ADD CONSTRAINT "stock_audits_conducted_by_users_id_fk" FOREIGN KEY ("conducted_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_audits" ADD CONSTRAINT "stock_audits_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_audits" ADD CONSTRAINT "fk_stock_audits_branch" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_audits" ADD CONSTRAINT "fk_stock_audits_warehouse" FOREIGN KEY ("tenant_id","warehouse_id") REFERENCES "public"."warehouses"("tenant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "fk_stock_transfer_items_transfer" FOREIGN KEY ("tenant_id","transfer_id") REFERENCES "public"."stock_transfers"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "fk_stock_transfer_items_product" FOREIGN KEY ("tenant_id","product_id") REFERENCES "public"."products"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "fk_stock_transfer_items_variant" FOREIGN KEY ("tenant_id","variant_id") REFERENCES "public"."product_variants"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "fk_stock_transfer_items_barcode" FOREIGN KEY ("tenant_id","barcode_id") REFERENCES "public"."product_barcodes"("tenant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_dispatched_by_users_id_fk" FOREIGN KEY ("dispatched_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_received_by_users_id_fk" FOREIGN KEY ("received_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_rejected_by_users_id_fk" FOREIGN KEY ("rejected_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_cancelled_by_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_transfers" ADD CONSTRAINT "fk_stock_transfers_from_branch" FOREIGN KEY ("tenant_id","from_branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_transfers" ADD CONSTRAINT "fk_stock_transfers_to_branch" FOREIGN KEY ("tenant_id","to_branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warehouses" ADD CONSTRAINT "fk_warehouses_tenant_branch" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_metal_types_tenant_code" ON "metal_types" USING btree ("tenant_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_product_barcodes_tenant_barcode" ON "product_barcodes" USING btree ("tenant_id","barcode");--> statement-breakpoint
CREATE INDEX "idx_product_barcodes_tenant_product_status" ON "product_barcodes" USING btree ("tenant_id","product_id","status");--> statement-breakpoint
CREATE INDEX "idx_product_barcodes_tenant_branch_status" ON "product_barcodes" USING btree ("tenant_id","branch_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_product_categories_tenant_code" ON "product_categories" USING btree ("tenant_id","code");--> statement-breakpoint
CREATE INDEX "idx_product_categories_tenant_parent_status" ON "product_categories" USING btree ("tenant_id","parent_id","status");--> statement-breakpoint
CREATE INDEX "idx_product_images_tenant_product" ON "product_images" USING btree ("tenant_id","product_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_product_variants_tenant_sku" ON "product_variants" USING btree ("tenant_id","sku");--> statement-breakpoint
CREATE INDEX "idx_product_variants_tenant_product" ON "product_variants" USING btree ("tenant_id","product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_products_tenant_code" ON "products" USING btree ("tenant_id","product_code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_products_tenant_sku" ON "products" USING btree ("tenant_id","sku");--> statement-breakpoint
CREATE INDEX "idx_products_tenant_cat_status" ON "products" USING btree ("tenant_id","category_id","status");--> statement-breakpoint
CREATE INDEX "idx_products_tenant_metal_purity" ON "products" USING btree ("tenant_id","metal_type_id","purity_id");--> statement-breakpoint
CREATE INDEX "idx_products_tenant_status_created" ON "products" USING btree ("tenant_id","status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_purity_masters_tenant_metal_code" ON "purity_masters" USING btree ("tenant_id","metal_type_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_branch_inv_no_variant" ON "branch_inventory" USING btree ("tenant_id","branch_id","product_id") WHERE "branch_inventory"."variant_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_branch_inv_with_variant" ON "branch_inventory" USING btree ("tenant_id","branch_id","product_id","variant_id") WHERE "branch_inventory"."variant_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_branch_inventory_tenant_branch_created" ON "branch_inventory" USING btree ("tenant_id","branch_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_branch_inventory_tenant_product" ON "branch_inventory" USING btree ("tenant_id","product_id");--> statement-breakpoint
CREATE INDEX "idx_gold_rates_lookup" ON "gold_rates" USING btree ("tenant_id","purity_id","branch_id","effective_from");--> statement-breakpoint
CREATE INDEX "idx_gold_rates_date_status" ON "gold_rates" USING btree ("tenant_id","rate_date","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_inv_movements_tenant_idempotency" ON "inventory_movements" USING btree ("tenant_id","idempotency_key") WHERE "inventory_movements"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_inv_movements_tenant_branch_created" ON "inventory_movements" USING btree ("tenant_id","branch_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_inv_movements_tenant_product_created" ON "inventory_movements" USING btree ("tenant_id","product_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_silver_rates_lookup" ON "silver_rates" USING btree ("tenant_id","purity_id","branch_id","effective_from");--> statement-breakpoint
CREATE INDEX "idx_silver_rates_date_status" ON "silver_rates" USING btree ("tenant_id","rate_date","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_stock_adjustments_number" ON "stock_adjustments" USING btree ("tenant_id","adjustment_number");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_stock_adjustments_idempotency" ON "stock_adjustments" USING btree ("tenant_id","idempotency_key") WHERE "stock_adjustments"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_stock_adjustments_branch_status" ON "stock_adjustments" USING btree ("tenant_id","branch_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_stock_audits_number" ON "stock_audits" USING btree ("tenant_id","audit_number");--> statement-breakpoint
CREATE INDEX "idx_stock_audits_branch_status" ON "stock_audits" USING btree ("tenant_id","branch_id","status");--> statement-breakpoint
CREATE INDEX "idx_stock_transfer_items_transfer" ON "stock_transfer_items" USING btree ("tenant_id","transfer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_stock_transfers_tenant_number" ON "stock_transfers" USING btree ("tenant_id","transfer_number");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_stock_transfers_tenant_idempotency" ON "stock_transfers" USING btree ("tenant_id","idempotency_key") WHERE "stock_transfers"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_stock_transfers_tenant_status_created" ON "stock_transfers" USING btree ("tenant_id","status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_warehouses_tenant_branch_code" ON "warehouses" USING btree ("tenant_id","branch_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_warehouses_default_per_branch" ON "warehouses" USING btree ("tenant_id","branch_id") WHERE "warehouses"."is_default" = true;--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "metal_types" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "metal_types"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "metal_types"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "product_barcodes" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "product_barcodes"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "product_barcodes"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "product_categories" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "product_categories"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "product_categories"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "product_images" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "product_images"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "product_images"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "product_variants" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "product_variants"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "product_variants"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "products" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "products"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "products"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "purity_masters" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "purity_masters"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "purity_masters"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "branch_scoped_isolation_policy" ON "branch_inventory" AS PERMISSIVE FOR ALL TO public USING ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "branch_inventory"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "branch_inventory"."tenant_id"
            AND uba.branch_id = "branch_inventory"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  )) WITH CHECK ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "branch_inventory"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "branch_inventory"."tenant_id"
            AND uba.branch_id = "branch_inventory"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  ));--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "gold_rates" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "gold_rates"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "gold_rates"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "branch_scoped_isolation_policy" ON "inventory_movements" AS PERMISSIVE FOR ALL TO public USING ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "inventory_movements"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "inventory_movements"."tenant_id"
            AND uba.branch_id = "inventory_movements"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  )) WITH CHECK ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "inventory_movements"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "inventory_movements"."tenant_id"
            AND uba.branch_id = "inventory_movements"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  ));--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "silver_rates" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "silver_rates"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "silver_rates"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "branch_scoped_isolation_policy" ON "stock_adjustments" AS PERMISSIVE FOR ALL TO public USING ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "stock_adjustments"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "stock_adjustments"."tenant_id"
            AND uba.branch_id = "stock_adjustments"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  )) WITH CHECK ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "stock_adjustments"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "stock_adjustments"."tenant_id"
            AND uba.branch_id = "stock_adjustments"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  ));--> statement-breakpoint
CREATE POLICY "branch_scoped_isolation_policy" ON "stock_audits" AS PERMISSIVE FOR ALL TO public USING ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "stock_audits"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "stock_audits"."tenant_id"
            AND uba.branch_id = "stock_audits"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  )) WITH CHECK ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "stock_audits"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "stock_audits"."tenant_id"
            AND uba.branch_id = "stock_audits"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  ));--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "stock_transfer_items" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "stock_transfer_items"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "stock_transfer_items"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "stock_transfers_branch_policy" ON "stock_transfers" AS PERMISSIVE FOR ALL TO public USING ((
        NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
        OR (
          "stock_transfers"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
          AND (
            NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
            OR EXISTS (
              SELECT 1 FROM user_branch_access uba
              WHERE uba.tenant_id = "stock_transfers"."tenant_id"
                AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
                AND uba.branch_id IN ("stock_transfers"."from_branch_id", "stock_transfers"."to_branch_id")
            )
          )
        )
      )) WITH CHECK ((
        NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
        OR (
          "stock_transfers"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
          AND (
            NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
            OR EXISTS (
              SELECT 1 FROM user_branch_access uba
              WHERE uba.tenant_id = "stock_transfers"."tenant_id"
                AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
                AND uba.branch_id IN ("stock_transfers"."from_branch_id", "stock_transfers"."to_branch_id")
            )
          )
        )
      ));--> statement-breakpoint
CREATE POLICY "branch_scoped_isolation_policy" ON "warehouses" AS PERMISSIVE FOR ALL TO public USING ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "warehouses"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "warehouses"."tenant_id"
            AND uba.branch_id = "warehouses"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  )) WITH CHECK ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "warehouses"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "warehouses"."tenant_id"
            AND uba.branch_id = "warehouses"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  ));