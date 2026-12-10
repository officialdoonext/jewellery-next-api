# Gamanext Jewellery ERP — Central Backend API

Centralized, multi-tenant, high-performance NestJS REST API powering:
1. **Gamanext Super Admin Portal**
2. **Jewellery Business Owner Portal**
3. **Branch Employee Portal**

---

## Documentation
- [Architecture Design](docs/ARCHITECTURE.md)
- [Security Architecture](docs/SECURITY.md)

---

## Technology Stack
- **Runtime**: Node.js 22 LTS + TypeScript (strict mode)
- **Framework**: NestJS (Express `NodeAdapter`)
- **Database**: PostgreSQL 16 + Drizzle ORM + Row Level Security (RLS)
- **Cache & Rate Limiting**: Redis 7 (`ioredis`)
- **Background Jobs**: BullMQ
- **Auth & Storage**: Supabase Auth (server-side JWT) & Storage abstraction (`StoragePort`)
- **Validation**: Zod (`ZodValidationPipe`)
- **API Docs**: Swagger / OpenAPI (`/api/docs`)
- **Logging & Tracing**: Pino structured JSON (`nestjs-pino`) + OpenTelemetry

---

## Development Setup

### 1. Environment Variables
```bash
cp .env.example .env
```
Update `.env` with your PostgreSQL, Redis, and Supabase credentials. Never commit `.env`.

### 2. Start PostgreSQL & Redis via Docker Compose
```bash
docker compose up -d postgres redis
```
To run the full containerized stack (PostgreSQL, Redis, and NestJS API):
```bash
docker compose up --build
```

### 3. Install Dependencies & Run
```bash
npm install
npm run start:dev
```

API base URL: `http://localhost:3000/api/v1`  
Swagger UI: `http://localhost:3000/api/docs`  
Liveness probe: `GET /api/v1/health/live`  
Readiness probe: `GET /api/v1/health/ready`

---

## Database Migrations & Seeds
```bash
# Generate Drizzle SQL migrations from schema changes
npm run db:generate

# Apply pending migrations using DATABASE_MIGRATION_URL
npm run db:migrate

# Run seed script
npm run db:seed

# Open Drizzle Studio
npm run db:studio
```

---

## Quality Checks & Testing
```bash
# TypeScript type-checking
npm run typecheck

# ESLint check
npm run lint

# Unit tests
npm test

# End-to-end HTTP pipeline tests
npm run test:e2e

# Live PostgreSQL RLS, composite FK, and migration tests (requires running PostgreSQL)
npm run test:db

# Production build
npm run build
```

---

## Production Deployment
1. Build production container target:
   ```bash
   docker build --target production -t gamanext-erp-api:latest .
   ```
2. Provision PostgreSQL with a dedicated non-superuser runtime role (`NOSUPERUSER NOBYPASSRLS`) for `DATABASE_URL` and an admin role for `DATABASE_MIGRATION_URL`.
3. Set `NODE_ENV=production`, `ENFORCE_HTTPS=true`, `TRUST_PROXY=true`, explicit `CORS_ORIGINS`, and real secrets via your secret manager.
4. Run `npm run db:migrate` before rolling out new application containers.

---

## Incremental Delivery Roadmap
- **Phase 1 (Completed)**: NestJS project foundation, strict TypeScript/ESLint, Zod env validation, PostgreSQL + Drizzle + transaction-local RLS context helper, Redis + BullMQ foundation, storage port, Pino logging + redaction, OpenTelemetry bootstrap, Helmet/CORS/rate limiting, Swagger, health endpoints, Docker Compose.
- **Phase 2 (Completed)**: Foundational multi-tenant PostgreSQL schemas (14 tables across `tenants`, `tenant_profiles`, `tenant_settings`, `branches`, `users`, `roles`, `permissions`, `role_permissions`, `tenant_memberships`, `user_branch_access`, `subscription_plans`, `subscription_features`, `subscriptions`, `subscription_payments`), composite foreign keys, Drizzle SQL migrations (`0000_cold_siren.sql`, `0001_rls_force_and_triggers.sql`), `ENABLE`/`FORCE ROW LEVEL SECURITY` policies, idempotent foundational seed script, `TenantContextRepository`, and cross-tenant isolation tests.
- **Phase 3 (Completed)**:
  - **Authentication (`/api/v1/auth`)**: Registration, email verification, login, refresh, logout, non-enumerating forgot-password, password reset with session revocation, MFA TOTP enroll/verify, active sessions listing/revocation, login history, server-side JWT verification (`RS256`/`ES256` JWKS + `HS256`), and global guards (`JwtAuthGuard`, `TenantContextGuard`, `PermissionsGuard`, `MfaGuard`, `SuperAdminGuard`).
  - **Tenant Registration & Business Profile (`/api/v1/onboarding/business`, `/api/v1/tenants/current`)**: Atomic multi-step business onboarding (tenant, `BUSINESS_OWNER` membership, GSTIN/PAN profile, financial year settings, first head-office branch, trial subscription, audit log) and profile/settings updates.
  - **Branches (`/api/v1/branches`)**: Branch CRUD with manager tenant-membership verification, branch-level access enforcement, and subscription branch quota checks.
  - **Users & Invitations (`/api/v1/users`)**: CSPRNG SHA-256-hashed employee invitations with expiry, resend, revoke, email-verified acceptance, role-scope & cross-tenant branch validation, user status activation/suspension, and session revocation.
  - **Subscriptions (`/api/v1/subscriptions`)**: Public plans catalog, active subscription + live usage/limits/features endpoint, and plan assignment/switching.
- **Phase 4 (Completed)**:
  - **Platform Admin Auth & Security (`/api/v1/admin/platform-users`, `/api/v1/admin/audit-logs`, `/api/v1/admin/security`)**: Dedicated `platform_admins` assignments, `PLATFORM`-scoped role trigger, mandatory MFA (`aal2`) on privileged operations, granular permission checks (`PermissionsGuard`), immutable `audit_logs` DB trigger (`trg_audit_logs_immutable`), failed login monitoring, and session revocation.
  - **Dashboard & Usage (`/api/v1/admin/dashboard`, `/api/v1/admin/usage`)**: Cached KPIs (MRR, revenue, registrations, renewals, failed payments) and precomputed `platform_usage_snapshots`.
  - **Tenant & Plan Lifecycle (`/api/v1/admin/tenants`, `/api/v1/admin/plans`, `/api/v1/admin/subscriptions`)**: Search/filter/create/edit/activate/suspend/reactivate tenants without deleting business records; plan CRUD + archiving; subscription assignment/upgrade/downgrade/renewal/trial/cancellation; and backend quota/feature enforcement (`SubscriptionEnforcementGuard`).
  - **Billing & Verified Webhooks (`/api/v1/admin/billing`, `/api/v1/webhooks/billing/:provider`)**: Subscription invoices, payment history, decimal-safe refunds, HMAC-SHA256 webhook signature verification (`HmacBillingProvider`), and idempotent `billing_webhook_events` deduplication.
  - **Support & Exceptional Access (`/api/v1/admin/support`)**: Support tickets, internal admin notes (hidden from tenants via RLS), and time-limited audited `support_access_grants`.
- **Phase 5A (Completed)**:
  - **Database Schema & Migrations (`0007_premium_prima.sql`, `0008_phase5a_rls_force_and_immutability.sql`)**: Added 16 PostgreSQL tables (`product_categories`, `products`, `product_variants`, `product_images`, `product_barcodes`, `metal_types`, `purity_masters`, `gold_rates`, `silver_rates`, `warehouses`, `branch_inventory`, `inventory_movements`, `stock_transfers`, `stock_transfer_items`, `stock_adjustments`, `stock_audits`) with `FORCE ROW LEVEL SECURITY`, branch-scoped RLS policies (`branchScopedIsolationPolicies`), composite foreign keys, indexed `(tenant_id, barcode)` uniqueness (`uq_product_barcodes_tenant_barcode`), and immutable `inventory_movements` trigger (`trg_inventory_movements_immutable`).
  - **Jewellery Catalog, Barcodes & Rates (`/api/v1/products/categories`, `/api/v1/products`, `/api/v1/barcodes`, `/api/v1/rates`)**: Hierarchical categories, metal & purity masters, decimal-safe jewellery pricing (`JewelleryPricingUtil` + `MoneyMath`), magic-byte validated image uploads, high-volume exact-match barcode lookup/generation/replacement, and immutable daily gold & silver rate history with approval workflow.
  - **Branch Inventory, Transfers & Audits (`/api/v1/inventory`, `/api/v1/inventory/transfers`)**: Row-locked (`SELECT ... FOR UPDATE`) opening/inward/outward/reserve/release stock operations, idempotency keys, inter-branch transfer lifecycle (request -> approve -> dispatch -> receive / reject / cancel), maker-checker stock adjustments, physical stock audits, and low stock alerts.
- **Phase 5B (Completed)**:
  - **Database Schema & Migrations (`0009_workable_deadpool.sql`, `0010_phase5b_rls_force_and_immutability.sql`)**: Added 17 PostgreSQL tables (`customer_groups`, `customers`, `customer_addresses`, `customer_documents`, `invoice_sequences`, `quotations`, `quotation_items`, `orders`, `order_items`, `invoices`, `invoice_items`, `invoice_payments`, `payment_transactions`, `sales_returns`, `sales_return_items`, `exchanges`, `refunds`) with `FORCE ROW LEVEL SECURITY`, branch-scoped RLS policies (`branchScopedIsolationPolicies`), atomic financial-year sequence allocation (`uq_invoice_sequences_scope`), immutable `payment_transactions` trigger (`trg_payment_transactions_immutable`), delete protection on financial tables (`trg_*_prevent_delete`), and confirmed-invoice tamper guard (`trg_invoices_prevent_confirmed_tamper`).
  - **Customer Management (`/api/v1/customers`)**: Customer registration, search, profile, status control, multi-address management, KYC reference masking + magic-byte validated document uploads, customer groups, and decimal-safe financial ledger/transaction history.
  - **Sales Billing, Orders, Quotations, Payments, Returns & Exchanges (`/api/v1/sales`)**: Decimal-safe jewellery billing engine (`BillingCalculator`), discount approval thresholds (`sales:approve`), draft/confirm/cancel invoice workflows with atomic inventory deduction & barcode tracking, PDF generation + BullMQ notification sharing, split/advance/verified external payments, approval-gated refunds, custom orders & quotation conversions, mandatory return inspection before inventory restock, and jewellery exchanges.
- **Phase 5C (Next)**: Gold Loans, Schemes, and Accounting modules.
