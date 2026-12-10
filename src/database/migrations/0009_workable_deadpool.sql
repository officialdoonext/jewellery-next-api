CREATE TYPE "public"."customer_address_type" AS ENUM('BILLING', 'SHIPPING', 'RESIDENTIAL', 'OFFICE');--> statement-breakpoint
CREATE TYPE "public"."customer_document_type" AS ENUM('KYC_ID', 'GST_CERTIFICATE', 'PAN_REF', 'PASSPORT_REF', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."customer_status" AS ENUM('ACTIVE', 'INACTIVE', 'BLOCKED');--> statement-breakpoint
CREATE TYPE "public"."exchange_status" AS ENUM('PENDING', 'COMPLETED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."invoice_payment_status" AS ENUM('UNPAID', 'PARTIALLY_PAID', 'PAID', 'REFUNDED', 'PARTIALLY_REFUNDED');--> statement-breakpoint
CREATE TYPE "public"."invoice_sequence_doc_type" AS ENUM('INVOICE', 'ORDER', 'QUOTATION', 'RETURN', 'EXCHANGE', 'PAYMENT_RECEIPT', 'REFUND');--> statement-breakpoint
CREATE TYPE "public"."invoice_status" AS ENUM('DRAFT', 'CONFIRMED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('PENDING', 'CONFIRMED', 'IN_PRODUCTION', 'READY', 'DELIVERED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE', 'ADVANCE_ADJUSTMENT', 'EXCHANGE_CREDIT');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('PENDING_VERIFICATION', 'VERIFIED', 'FAILED', 'REFUNDED', 'VOIDED');--> statement-breakpoint
CREATE TYPE "public"."payment_transaction_type" AS ENUM('PAYMENT', 'ADVANCE', 'REFUND', 'REVERSAL');--> statement-breakpoint
CREATE TYPE "public"."quotation_status" AS ENUM('DRAFT', 'SENT', 'ACCEPTED', 'CONVERTED', 'EXPIRED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."refund_status" AS ENUM('PENDING_APPROVAL', 'APPROVED', 'PROCESSED', 'REJECTED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."sales_return_status" AS ENUM('PENDING_INSPECTION', 'INSPECTED_PASSED', 'INSPECTED_FAILED', 'APPROVED', 'REJECTED', 'COMPLETED');--> statement-breakpoint
CREATE TYPE "public"."wastage_type" AS ENUM('PERCENTAGE', 'FIXED_GRAMS', 'FIXED_AMOUNT');--> statement-breakpoint
CREATE TABLE "customer_addresses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"address_type" "customer_address_type" DEFAULT 'BILLING' NOT NULL,
	"address_line1" varchar(255) NOT NULL,
	"address_line2" varchar(255),
	"city" varchar(100) NOT NULL,
	"state" varchar(100) NOT NULL,
	"postal_code" varchar(20) NOT NULL,
	"country" varchar(2) DEFAULT 'IN' NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	CONSTRAINT "chk_customer_addresses_country_len" CHECK (char_length("customer_addresses"."country") = 2)
);
--> statement-breakpoint
ALTER TABLE "customer_addresses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "customer_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"document_type" "customer_document_type" DEFAULT 'KYC_ID' NOT NULL,
	"reference_number_masked" varchar(64),
	"storage_key" varchar(512) NOT NULL,
	"content_type" varchar(64) NOT NULL,
	"size_bytes" integer NOT NULL,
	"is_verified" boolean DEFAULT false NOT NULL,
	"verified_by_user_id" uuid,
	"uploaded_by_user_id" uuid,
	CONSTRAINT "chk_customer_documents_size_pos" CHECK ("customer_documents"."size_bytes" > 0)
);
--> statement-breakpoint
ALTER TABLE "customer_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "customer_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"code" varchar(32) NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text,
	"default_discount_percent" numeric(8, 4) DEFAULT '0.0000' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "uq_customer_groups_tenant_id_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "chk_customer_groups_discount_range" CHECK ("customer_groups"."default_discount_percent" >= 0 AND "customer_groups"."default_discount_percent" <= 100)
);
--> statement-breakpoint
ALTER TABLE "customer_groups" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid,
	"group_id" uuid,
	"customer_code" varchar(48) NOT NULL,
	"full_name" varchar(200) NOT NULL,
	"mobile_number" varchar(32) NOT NULL,
	"email" varchar(255),
	"date_of_birth" date,
	"address_line1" varchar(255),
	"address_line2" varchar(255),
	"city" varchar(100),
	"state" varchar(100),
	"postal_code" varchar(20),
	"country" varchar(2) DEFAULT 'IN' NOT NULL,
	"gstin" varchar(20),
	"kyc_reference" varchar(64),
	"notes" text,
	"status" "customer_status" DEFAULT 'ACTIVE' NOT NULL,
	"created_by_user_id" uuid,
	CONSTRAINT "uq_customers_tenant_id_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "chk_customers_country_len" CHECK (char_length("customers"."country") = 2)
);
--> statement-breakpoint
ALTER TABLE "customers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "exchanges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"sales_return_id" uuid NOT NULL,
	"replacement_invoice_id" uuid NOT NULL,
	"exchange_number" varchar(64) NOT NULL,
	"status" "exchange_status" DEFAULT 'COMPLETED' NOT NULL,
	"returned_valuation" numeric(18, 4) NOT NULL,
	"new_invoice_total" numeric(18, 4) NOT NULL,
	"net_difference_amount" numeric(18, 4) NOT NULL,
	"additional_payment_due" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"refund_due" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"notes" text,
	"created_by_user_id" uuid,
	CONSTRAINT "chk_exchanges_amounts_non_neg" CHECK ("exchanges"."additional_payment_due" >= 0 AND "exchanges"."refund_due" >= 0)
);
--> statement-breakpoint
ALTER TABLE "exchanges" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invoice_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"variant_id" uuid,
	"barcode_id" uuid,
	"barcode" varchar(64),
	"item_name" varchar(200) NOT NULL,
	"product_code" varchar(64) NOT NULL,
	"hsn_code" varchar(16) DEFAULT '7113' NOT NULL,
	"purity_code" varchar(32) NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"pricing_method" "pricing_method" DEFAULT 'WEIGHT_BASED' NOT NULL,
	"gross_weight" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"stone_weight" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"net_weight" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"applied_gold_rate_per_gram" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"metal_value" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"wastage_type" "wastage_type" DEFAULT 'PERCENTAGE' NOT NULL,
	"wastage_value" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"wastage_weight" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"wastage_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"making_charge_type" "making_charge_type" DEFAULT 'PERCENTAGE' NOT NULL,
	"making_charge_input" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"making_charge_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"stone_value" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"discount_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"taxable_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"gst_rate" numeric(8, 4) DEFAULT '3.0000' NOT NULL,
	"gst_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"line_total" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"returned_quantity" integer DEFAULT 0 NOT NULL,
	"returned_weight" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	CONSTRAINT "uq_invoice_items_tenant_id_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "chk_invoice_items_qty_weights" CHECK ("invoice_items"."quantity" > 0 AND "invoice_items"."returned_quantity" >= 0 AND "invoice_items"."returned_quantity" <= "invoice_items"."quantity" AND "invoice_items"."gross_weight" >= 0 AND "invoice_items"."net_weight" >= 0)
);
--> statement-breakpoint
ALTER TABLE "invoice_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invoice_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"invoice_id" uuid,
	"order_id" uuid,
	"customer_id" uuid NOT NULL,
	"receipt_number" varchar(64) NOT NULL,
	"payment_method" "payment_method" NOT NULL,
	"status" "payment_status" DEFAULT 'VERIFIED' NOT NULL,
	"amount" numeric(18, 4) NOT NULL,
	"is_advance" boolean DEFAULT false NOT NULL,
	"gateway_reference" varchar(128),
	"verified_at" timestamp with time zone,
	"verified_by_user_id" uuid,
	"idempotency_key" varchar(128),
	"notes" text,
	"collected_by_user_id" uuid,
	CONSTRAINT "uq_invoice_payments_tenant_id_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "chk_invoice_payments_amount_pos" CHECK ("invoice_payments"."amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "invoice_payments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invoice_sequences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"document_type" "invoice_sequence_doc_type" DEFAULT 'INVOICE' NOT NULL,
	"financial_year" varchar(16) NOT NULL,
	"prefix" varchar(24) NOT NULL,
	"current_number" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "chk_invoice_sequences_non_negative" CHECK ("invoice_sequences"."current_number" >= 0)
);
--> statement-breakpoint
ALTER TABLE "invoice_sequences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"order_id" uuid,
	"quotation_id" uuid,
	"invoice_number" varchar(64) NOT NULL,
	"financial_year" varchar(16) NOT NULL,
	"invoice_date" date NOT NULL,
	"status" "invoice_status" DEFAULT 'DRAFT' NOT NULL,
	"payment_status" "invoice_payment_status" DEFAULT 'UNPAID' NOT NULL,
	"currency_code" varchar(3) DEFAULT 'INR' NOT NULL,
	"total_gross_weight" numeric(14, 4) DEFAULT '0.0000' NOT NULL,
	"total_stone_weight" numeric(14, 4) DEFAULT '0.0000' NOT NULL,
	"total_net_weight" numeric(14, 4) DEFAULT '0.0000' NOT NULL,
	"total_metal_value" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"total_making_charges" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"total_wastage_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"total_stone_value" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"discount_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"discount_approved_by" uuid,
	"taxable_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"tax_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"round_off_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"grand_total" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"paid_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"balance_due" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"idempotency_key" varchar(128),
	"confirmed_at" timestamp with time zone,
	"confirmed_by_user_id" uuid,
	"cancelled_at" timestamp with time zone,
	"cancelled_by_user_id" uuid,
	"cancellation_reason" text,
	"pdf_storage_key" varchar(512),
	"pricing_snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"notes" text,
	"created_by_user_id" uuid,
	CONSTRAINT "uq_invoices_tenant_id_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "chk_invoices_amounts_non_neg" CHECK ("invoices"."grand_total" >= 0 AND "invoices"."paid_amount" >= 0 AND "invoices"."balance_due" >= 0 AND "invoices"."discount_amount" >= 0)
);
--> statement-breakpoint
ALTER TABLE "invoices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"product_id" uuid,
	"item_description" varchar(255) NOT NULL,
	"purity_code" varchar(32) NOT NULL,
	"estimated_gross_weight" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"estimated_net_weight" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"custom_specifications" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"estimated_price" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	CONSTRAINT "chk_order_items_qty_pos" CHECK ("order_items"."quantity" > 0)
);
--> statement-breakpoint
ALTER TABLE "order_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"quotation_id" uuid,
	"order_number" varchar(64) NOT NULL,
	"order_date" date NOT NULL,
	"expected_delivery_date" date,
	"status" "order_status" DEFAULT 'PENDING' NOT NULL,
	"currency_code" varchar(3) DEFAULT 'INR' NOT NULL,
	"estimated_total" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"advance_paid" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"remaining_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"assigned_employee_id" uuid,
	"status_history" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" text,
	"created_by_user_id" uuid,
	CONSTRAINT "uq_orders_tenant_id_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "chk_orders_amounts" CHECK ("orders"."estimated_total" >= 0 AND "orders"."advance_paid" >= 0 AND "orders"."remaining_amount" >= 0)
);
--> statement-breakpoint
ALTER TABLE "orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "payment_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"invoice_id" uuid,
	"order_id" uuid,
	"invoice_payment_id" uuid,
	"transaction_type" "payment_transaction_type" NOT NULL,
	"payment_method" "payment_method" NOT NULL,
	"status" "payment_status" NOT NULL,
	"amount" numeric(18, 4) NOT NULL,
	"external_reference" varchar(128),
	"idempotency_key" varchar(128),
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"recorded_by_user_id" uuid,
	CONSTRAINT "chk_payment_transactions_amount_pos" CHECK ("payment_transactions"."amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "payment_transactions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "quotation_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"quotation_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"variant_id" uuid,
	"barcode" varchar(64),
	"item_name" varchar(200) NOT NULL,
	"purity_code" varchar(32) NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"pricing_method" "pricing_method" DEFAULT 'WEIGHT_BASED' NOT NULL,
	"gross_weight" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"stone_weight" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"net_weight" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"metal_rate_per_gram" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"metal_value" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"wastage_type" "wastage_type" DEFAULT 'PERCENTAGE' NOT NULL,
	"wastage_value" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"wastage_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"making_charge_type" "making_charge_type" DEFAULT 'PERCENTAGE' NOT NULL,
	"making_charge_input" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"making_charge_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"stone_value" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"discount_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"taxable_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"gst_rate" numeric(8, 4) DEFAULT '3.0000' NOT NULL,
	"gst_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"line_total" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	CONSTRAINT "chk_quotation_items_qty_pos" CHECK ("quotation_items"."quantity" > 0)
);
--> statement-breakpoint
ALTER TABLE "quotation_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "quotations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"quotation_number" varchar(64) NOT NULL,
	"quotation_date" date NOT NULL,
	"expiry_date" date NOT NULL,
	"status" "quotation_status" DEFAULT 'DRAFT' NOT NULL,
	"currency_code" varchar(3) DEFAULT 'INR' NOT NULL,
	"subtotal_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"discount_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"taxable_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"tax_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"round_off_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"grand_total" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"converted_order_id" uuid,
	"converted_invoice_id" uuid,
	"notes" text,
	"created_by_user_id" uuid,
	CONSTRAINT "uq_quotations_tenant_id_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "chk_quotations_totals_non_neg" CHECK ("quotations"."grand_total" >= 0 AND "quotations"."discount_amount" >= 0)
);
--> statement-breakpoint
ALTER TABLE "quotations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "refunds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"invoice_id" uuid,
	"sales_return_id" uuid,
	"refund_number" varchar(64) NOT NULL,
	"refund_method" "payment_method" NOT NULL,
	"status" "refund_status" DEFAULT 'PENDING_APPROVAL' NOT NULL,
	"amount" numeric(18, 4) NOT NULL,
	"reason" text NOT NULL,
	"gateway_reference" varchar(128),
	"idempotency_key" varchar(128),
	"requested_by_user_id" uuid,
	"approved_by_user_id" uuid,
	"approved_at" timestamp with time zone,
	"processed_at" timestamp with time zone,
	CONSTRAINT "chk_refunds_amount_pos" CHECK ("refunds"."amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "refunds" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sales_return_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"sales_return_id" uuid NOT NULL,
	"original_invoice_item_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"variant_id" uuid,
	"quantity" integer NOT NULL,
	"returned_gross_weight" numeric(12, 4) NOT NULL,
	"returned_net_weight" numeric(12, 4) NOT NULL,
	"return_valuation" numeric(18, 4) NOT NULL,
	"restock_verified" boolean DEFAULT false NOT NULL,
	CONSTRAINT "chk_sales_return_items_qty_pos" CHECK ("sales_return_items"."quantity" > 0 AND "sales_return_items"."return_valuation" >= 0)
);
--> statement-breakpoint
ALTER TABLE "sales_return_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sales_returns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"original_invoice_id" uuid NOT NULL,
	"return_number" varchar(64) NOT NULL,
	"return_date" date NOT NULL,
	"status" "sales_return_status" DEFAULT 'PENDING_INSPECTION' NOT NULL,
	"total_returned_weight" numeric(14, 4) DEFAULT '0.0000' NOT NULL,
	"gross_return_valuation" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"deduction_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"net_refundable_amount" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"reason" text NOT NULL,
	"inspected_by_user_id" uuid,
	"inspected_at" timestamp with time zone,
	"inspection_notes" text,
	"approved_by_user_id" uuid,
	"approved_at" timestamp with time zone,
	"restocked" boolean DEFAULT false NOT NULL,
	"restocked_at" timestamp with time zone,
	"created_by_user_id" uuid,
	CONSTRAINT "uq_sales_returns_tenant_id_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "chk_sales_returns_amounts" CHECK ("sales_returns"."total_returned_weight" >= 0 AND "sales_returns"."net_refundable_amount" >= 0 AND "sales_returns"."deduction_amount" >= 0)
);
--> statement-breakpoint
ALTER TABLE "sales_returns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "customer_addresses" ADD CONSTRAINT "fk_customer_addresses_tenant_customer" FOREIGN KEY ("tenant_id","customer_id") REFERENCES "public"."customers"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_documents" ADD CONSTRAINT "customer_documents_verified_by_user_id_users_id_fk" FOREIGN KEY ("verified_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_documents" ADD CONSTRAINT "customer_documents_uploaded_by_user_id_users_id_fk" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_documents" ADD CONSTRAINT "fk_customer_documents_tenant_customer" FOREIGN KEY ("tenant_id","customer_id") REFERENCES "public"."customers"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_groups" ADD CONSTRAINT "fk_customer_groups_tenant" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "fk_customers_tenant" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "fk_customers_tenant_branch" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "fk_customers_tenant_group" FOREIGN KEY ("tenant_id","group_id") REFERENCES "public"."customer_groups"("tenant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exchanges" ADD CONSTRAINT "exchanges_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exchanges" ADD CONSTRAINT "fk_exchanges_tenant_branch" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exchanges" ADD CONSTRAINT "fk_exchanges_tenant_customer" FOREIGN KEY ("tenant_id","customer_id") REFERENCES "public"."customers"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exchanges" ADD CONSTRAINT "fk_exchanges_tenant_return" FOREIGN KEY ("tenant_id","sales_return_id") REFERENCES "public"."sales_returns"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exchanges" ADD CONSTRAINT "fk_exchanges_tenant_invoice" FOREIGN KEY ("tenant_id","replacement_invoice_id") REFERENCES "public"."invoices"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "fk_invoice_items_tenant_invoice" FOREIGN KEY ("tenant_id","invoice_id") REFERENCES "public"."invoices"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "fk_invoice_items_tenant_product" FOREIGN KEY ("tenant_id","product_id") REFERENCES "public"."products"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "fk_invoice_items_tenant_variant" FOREIGN KEY ("tenant_id","variant_id") REFERENCES "public"."product_variants"("tenant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "fk_invoice_items_tenant_barcode" FOREIGN KEY ("tenant_id","barcode_id") REFERENCES "public"."product_barcodes"("tenant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_payments" ADD CONSTRAINT "invoice_payments_verified_by_user_id_users_id_fk" FOREIGN KEY ("verified_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_payments" ADD CONSTRAINT "invoice_payments_collected_by_user_id_users_id_fk" FOREIGN KEY ("collected_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_payments" ADD CONSTRAINT "fk_invoice_payments_tenant_branch" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_payments" ADD CONSTRAINT "fk_invoice_payments_tenant_invoice" FOREIGN KEY ("tenant_id","invoice_id") REFERENCES "public"."invoices"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_payments" ADD CONSTRAINT "fk_invoice_payments_tenant_order" FOREIGN KEY ("tenant_id","order_id") REFERENCES "public"."orders"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_payments" ADD CONSTRAINT "fk_invoice_payments_tenant_customer" FOREIGN KEY ("tenant_id","customer_id") REFERENCES "public"."customers"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_sequences" ADD CONSTRAINT "fk_invoice_sequences_tenant_branch" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_discount_approved_by_users_id_fk" FOREIGN KEY ("discount_approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_confirmed_by_user_id_users_id_fk" FOREIGN KEY ("confirmed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_cancelled_by_user_id_users_id_fk" FOREIGN KEY ("cancelled_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "fk_invoices_tenant" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "fk_invoices_tenant_branch" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "fk_invoices_tenant_customer" FOREIGN KEY ("tenant_id","customer_id") REFERENCES "public"."customers"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "fk_invoices_tenant_order" FOREIGN KEY ("tenant_id","order_id") REFERENCES "public"."orders"("tenant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "fk_invoices_tenant_quotation" FOREIGN KEY ("tenant_id","quotation_id") REFERENCES "public"."quotations"("tenant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "fk_order_items_tenant_order" FOREIGN KEY ("tenant_id","order_id") REFERENCES "public"."orders"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "fk_order_items_tenant_product" FOREIGN KEY ("tenant_id","product_id") REFERENCES "public"."products"("tenant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_assigned_employee_id_users_id_fk" FOREIGN KEY ("assigned_employee_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "fk_orders_tenant_branch" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "fk_orders_tenant_customer" FOREIGN KEY ("tenant_id","customer_id") REFERENCES "public"."customers"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "fk_orders_tenant_quotation" FOREIGN KEY ("tenant_id","quotation_id") REFERENCES "public"."quotations"("tenant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_recorded_by_user_id_users_id_fk" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "fk_payment_transactions_tenant_branch" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "fk_payment_transactions_tenant_customer" FOREIGN KEY ("tenant_id","customer_id") REFERENCES "public"."customers"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "fk_payment_transactions_tenant_payment" FOREIGN KEY ("tenant_id","invoice_payment_id") REFERENCES "public"."invoice_payments"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotation_items" ADD CONSTRAINT "fk_quotation_items_tenant_quotation" FOREIGN KEY ("tenant_id","quotation_id") REFERENCES "public"."quotations"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotation_items" ADD CONSTRAINT "fk_quotation_items_tenant_product" FOREIGN KEY ("tenant_id","product_id") REFERENCES "public"."products"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotations" ADD CONSTRAINT "fk_quotations_tenant" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotations" ADD CONSTRAINT "fk_quotations_tenant_branch" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotations" ADD CONSTRAINT "fk_quotations_tenant_customer" FOREIGN KEY ("tenant_id","customer_id") REFERENCES "public"."customers"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_requested_by_user_id_users_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_approved_by_user_id_users_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "fk_refunds_tenant_branch" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "fk_refunds_tenant_customer" FOREIGN KEY ("tenant_id","customer_id") REFERENCES "public"."customers"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "fk_refunds_tenant_invoice" FOREIGN KEY ("tenant_id","invoice_id") REFERENCES "public"."invoices"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "fk_refunds_tenant_return" FOREIGN KEY ("tenant_id","sales_return_id") REFERENCES "public"."sales_returns"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_return_items" ADD CONSTRAINT "fk_sales_return_items_tenant_return" FOREIGN KEY ("tenant_id","sales_return_id") REFERENCES "public"."sales_returns"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_return_items" ADD CONSTRAINT "fk_sales_return_items_tenant_inv_item" FOREIGN KEY ("tenant_id","original_invoice_item_id") REFERENCES "public"."invoice_items"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_return_items" ADD CONSTRAINT "fk_sales_return_items_tenant_product" FOREIGN KEY ("tenant_id","product_id") REFERENCES "public"."products"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_returns" ADD CONSTRAINT "sales_returns_inspected_by_user_id_users_id_fk" FOREIGN KEY ("inspected_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_returns" ADD CONSTRAINT "sales_returns_approved_by_user_id_users_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_returns" ADD CONSTRAINT "sales_returns_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_returns" ADD CONSTRAINT "fk_sales_returns_tenant_branch" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_returns" ADD CONSTRAINT "fk_sales_returns_tenant_customer" FOREIGN KEY ("tenant_id","customer_id") REFERENCES "public"."customers"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_returns" ADD CONSTRAINT "fk_sales_returns_tenant_invoice" FOREIGN KEY ("tenant_id","original_invoice_id") REFERENCES "public"."invoices"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_customer_addresses_tenant_customer" ON "customer_addresses" USING btree ("tenant_id","customer_id");--> statement-breakpoint
CREATE INDEX "idx_customer_documents_tenant_customer" ON "customer_documents" USING btree ("tenant_id","customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_customer_groups_tenant_code" ON "customer_groups" USING btree ("tenant_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_customers_tenant_code" ON "customers" USING btree ("tenant_id","customer_code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_customers_tenant_mobile" ON "customers" USING btree ("tenant_id","mobile_number");--> statement-breakpoint
CREATE INDEX "idx_customers_tenant_status_created" ON "customers" USING btree ("tenant_id","status","created_at");--> statement-breakpoint
CREATE INDEX "idx_customers_tenant_name" ON "customers" USING btree ("tenant_id","full_name");--> statement-breakpoint
CREATE INDEX "idx_customers_tenant_branch_created" ON "customers" USING btree ("tenant_id","branch_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_exchanges_tenant_number" ON "exchanges" USING btree ("tenant_id","exchange_number");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_exchanges_tenant_return" ON "exchanges" USING btree ("tenant_id","sales_return_id");--> statement-breakpoint
CREATE INDEX "idx_exchanges_tenant_branch_created" ON "exchanges" USING btree ("tenant_id","branch_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_invoice_items_tenant_invoice" ON "invoice_items" USING btree ("tenant_id","invoice_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_invoice_payments_tenant_receipt" ON "invoice_payments" USING btree ("tenant_id","receipt_number");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_invoice_payments_tenant_idempotency" ON "invoice_payments" USING btree ("tenant_id","idempotency_key") WHERE "invoice_payments"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_invoice_payments_tenant_invoice" ON "invoice_payments" USING btree ("tenant_id","invoice_id");--> statement-breakpoint
CREATE INDEX "idx_invoice_payments_tenant_customer_created" ON "invoice_payments" USING btree ("tenant_id","customer_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_invoice_sequences_scope" ON "invoice_sequences" USING btree ("tenant_id","branch_id","document_type","financial_year");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_invoices_tenant_number" ON "invoices" USING btree ("tenant_id","invoice_number");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_invoices_tenant_idempotency" ON "invoices" USING btree ("tenant_id","idempotency_key") WHERE "invoices"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_invoices_tenant_branch_created" ON "invoices" USING btree ("tenant_id","branch_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_invoices_tenant_customer_created" ON "invoices" USING btree ("tenant_id","customer_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_invoices_tenant_status_payment" ON "invoices" USING btree ("tenant_id","status","payment_status");--> statement-breakpoint
CREATE INDEX "idx_order_items_tenant_order" ON "order_items" USING btree ("tenant_id","order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_orders_tenant_number" ON "orders" USING btree ("tenant_id","order_number");--> statement-breakpoint
CREATE INDEX "idx_orders_tenant_branch_status_created" ON "orders" USING btree ("tenant_id","branch_id","status","created_at");--> statement-breakpoint
CREATE INDEX "idx_orders_tenant_customer" ON "orders" USING btree ("tenant_id","customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_payment_transactions_tenant_idempotency" ON "payment_transactions" USING btree ("tenant_id","idempotency_key") WHERE "payment_transactions"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_payment_transactions_tenant_branch_created" ON "payment_transactions" USING btree ("tenant_id","branch_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_payment_transactions_tenant_customer_created" ON "payment_transactions" USING btree ("tenant_id","customer_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_quotation_items_tenant_quotation" ON "quotation_items" USING btree ("tenant_id","quotation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_quotations_tenant_number" ON "quotations" USING btree ("tenant_id","quotation_number");--> statement-breakpoint
CREATE INDEX "idx_quotations_tenant_branch_created" ON "quotations" USING btree ("tenant_id","branch_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_quotations_tenant_customer_status" ON "quotations" USING btree ("tenant_id","customer_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_refunds_tenant_number" ON "refunds" USING btree ("tenant_id","refund_number");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_refunds_tenant_idempotency" ON "refunds" USING btree ("tenant_id","idempotency_key") WHERE "refunds"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_refunds_tenant_branch_status" ON "refunds" USING btree ("tenant_id","branch_id","status");--> statement-breakpoint
CREATE INDEX "idx_sales_return_items_tenant_return" ON "sales_return_items" USING btree ("tenant_id","sales_return_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_sales_returns_tenant_number" ON "sales_returns" USING btree ("tenant_id","return_number");--> statement-breakpoint
CREATE INDEX "idx_sales_returns_tenant_branch_created" ON "sales_returns" USING btree ("tenant_id","branch_id","created_at");--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "customer_addresses" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "customer_addresses"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "customer_addresses"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "customer_documents" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "customer_documents"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "customer_documents"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "customer_groups" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "customer_groups"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "customer_groups"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "customers" AS PERMISSIVE FOR ALL TO public USING ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "customers"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)) WITH CHECK ((NULLIF(current_setting('app.is_super_admin', true), '') = 'true' OR "customers"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "branch_scoped_isolation_policy" ON "exchanges" AS PERMISSIVE FOR ALL TO public USING ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "exchanges"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "exchanges"."tenant_id"
            AND uba.branch_id = "exchanges"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  )) WITH CHECK ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "exchanges"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "exchanges"."tenant_id"
            AND uba.branch_id = "exchanges"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  ));--> statement-breakpoint
CREATE POLICY "branch_scoped_isolation_policy" ON "invoice_items" AS PERMISSIVE FOR ALL TO public USING ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "invoice_items"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "invoice_items"."tenant_id"
            AND uba.branch_id = "invoice_items"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  )) WITH CHECK ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "invoice_items"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "invoice_items"."tenant_id"
            AND uba.branch_id = "invoice_items"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  ));--> statement-breakpoint
CREATE POLICY "branch_scoped_isolation_policy" ON "invoice_payments" AS PERMISSIVE FOR ALL TO public USING ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "invoice_payments"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "invoice_payments"."tenant_id"
            AND uba.branch_id = "invoice_payments"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  )) WITH CHECK ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "invoice_payments"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "invoice_payments"."tenant_id"
            AND uba.branch_id = "invoice_payments"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  ));--> statement-breakpoint
CREATE POLICY "branch_scoped_isolation_policy" ON "invoice_sequences" AS PERMISSIVE FOR ALL TO public USING ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "invoice_sequences"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "invoice_sequences"."tenant_id"
            AND uba.branch_id = "invoice_sequences"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  )) WITH CHECK ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "invoice_sequences"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "invoice_sequences"."tenant_id"
            AND uba.branch_id = "invoice_sequences"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  ));--> statement-breakpoint
CREATE POLICY "branch_scoped_isolation_policy" ON "invoices" AS PERMISSIVE FOR ALL TO public USING ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "invoices"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "invoices"."tenant_id"
            AND uba.branch_id = "invoices"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  )) WITH CHECK ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "invoices"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "invoices"."tenant_id"
            AND uba.branch_id = "invoices"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  ));--> statement-breakpoint
CREATE POLICY "branch_scoped_isolation_policy" ON "order_items" AS PERMISSIVE FOR ALL TO public USING ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "order_items"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "order_items"."tenant_id"
            AND uba.branch_id = "order_items"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  )) WITH CHECK ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "order_items"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "order_items"."tenant_id"
            AND uba.branch_id = "order_items"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  ));--> statement-breakpoint
CREATE POLICY "branch_scoped_isolation_policy" ON "orders" AS PERMISSIVE FOR ALL TO public USING ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "orders"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "orders"."tenant_id"
            AND uba.branch_id = "orders"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  )) WITH CHECK ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "orders"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "orders"."tenant_id"
            AND uba.branch_id = "orders"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  ));--> statement-breakpoint
CREATE POLICY "branch_scoped_isolation_policy" ON "payment_transactions" AS PERMISSIVE FOR ALL TO public USING ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "payment_transactions"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "payment_transactions"."tenant_id"
            AND uba.branch_id = "payment_transactions"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  )) WITH CHECK ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "payment_transactions"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "payment_transactions"."tenant_id"
            AND uba.branch_id = "payment_transactions"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  ));--> statement-breakpoint
CREATE POLICY "branch_scoped_isolation_policy" ON "quotation_items" AS PERMISSIVE FOR ALL TO public USING ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "quotation_items"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "quotation_items"."tenant_id"
            AND uba.branch_id = "quotation_items"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  )) WITH CHECK ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "quotation_items"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "quotation_items"."tenant_id"
            AND uba.branch_id = "quotation_items"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  ));--> statement-breakpoint
CREATE POLICY "branch_scoped_isolation_policy" ON "quotations" AS PERMISSIVE FOR ALL TO public USING ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "quotations"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "quotations"."tenant_id"
            AND uba.branch_id = "quotations"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  )) WITH CHECK ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "quotations"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "quotations"."tenant_id"
            AND uba.branch_id = "quotations"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  ));--> statement-breakpoint
CREATE POLICY "branch_scoped_isolation_policy" ON "refunds" AS PERMISSIVE FOR ALL TO public USING ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "refunds"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "refunds"."tenant_id"
            AND uba.branch_id = "refunds"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  )) WITH CHECK ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "refunds"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "refunds"."tenant_id"
            AND uba.branch_id = "refunds"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  ));--> statement-breakpoint
CREATE POLICY "branch_scoped_isolation_policy" ON "sales_return_items" AS PERMISSIVE FOR ALL TO public USING ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "sales_return_items"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "sales_return_items"."tenant_id"
            AND uba.branch_id = "sales_return_items"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  )) WITH CHECK ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "sales_return_items"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "sales_return_items"."tenant_id"
            AND uba.branch_id = "sales_return_items"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  ));--> statement-breakpoint
CREATE POLICY "branch_scoped_isolation_policy" ON "sales_returns" AS PERMISSIVE FOR ALL TO public USING ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "sales_returns"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "sales_returns"."tenant_id"
            AND uba.branch_id = "sales_returns"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  )) WITH CHECK ((
    NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
    OR (
      "sales_returns"."tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      AND (
        NULLIF(current_setting('app.has_all_branch_access', true), '') = 'true'
        OR EXISTS (
          SELECT 1 FROM user_branch_access uba
          WHERE uba.tenant_id = "sales_returns"."tenant_id"
            AND uba.branch_id = "sales_returns"."branch_id"
            AND uba.user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
      )
    )
  ));