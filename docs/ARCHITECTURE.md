# Gamanext Jewellery ERP — Central Backend Architecture

## 1. System Context & Topology

Gamanext Jewellery ERP uses a **Modular Monolith** built on NestJS (TypeScript strict mode, Node.js LTS) serving three independent frontend portals through a single versioned REST API (`/api/v1`):

1. **Gamanext Super Admin Portal** (Platform governance, tenant provisioning, subscriptions, platform telemetry)
2. **Jewellery Business Owner Portal** (Multi-branch management, financial dashboards, pricing, approvals, staff & RBAC)
3. **Branch Employee Portal** (POS billing, barcode lookup, stock management, gold loans, savings schemes, customer KYC)

```text
+-------------------------------------------------------------------+
|  Frontends: Super Admin Portal | Business Owner | Branch Employee |
+-------------------------------------------------------------------+
                                 |
                         HTTPS REST API (/api/v1)
                                 |
+-------------------------------------------------------------------+
|                NestJS Modular Monolith (NodeAdapter)               |
|                                                                   |
|  HTTP Pipeline: RequestId -> Helmet/CORS -> RateLimit ->          |
|                 JwtAuthGuard -> TenantContextGuard ->             |
|                 PermissionsGuard -> ZodValidationPipe ->          |
|                 IdempotencyInterceptor -> ResponseInterceptor     |
|                                                                   |
|  Business Modules:                                                |
|   - Auth & Session     - Tenants & Onboarding  - Subscriptions    |
|   - Branches           - Users, Roles & RBAC   - Super Admin      |
|   - Products & Rates   - Inventory & Audits    - Customers & KYC  |
|   - Sales & Billing    - Gold Loans            - Schemes          |
|   - Accounting         - Reports               - Notifications    |
|   - Audit Logs                                                    |
+-------------------------------------------------------------------+
       |                    |                    |              |
       v                    v                    v              v
+--------------+    +---------------+    +-------------+  +-----------+
| PostgreSQL   |    | Redis         |    | BullMQ      |  | Storage   |
| (Drizzle ORM |    | (Rate limit,  |    | (PDFs, SMS, |  | Port      |
|  + RLS +     |    |  ref-data     |    |  WhatsApp,  |  | (Supabase |
|  ACID Tx)    |    |  cache)       |    |  reminders) |  |  / S3)    |
+--------------+    +---------------+    +-------------+  +-----------+
```

### Why Modular Monolith (Not Microservices)
A jewellery ERP requires strict ACID atomicity across domains: creating a sales invoice must simultaneously decrement branch inventory, record customer ledger entries, generate a double-entry accounting journal, mark a scheme redemption or exchange credit, and write an immutable audit log. A modular monolith executes these inside a single PostgreSQL transaction without distributed 2PC/Saga failure modes while preserving clean module boundaries via NestJS DI and repository abstractions.

---

## 2. HTTP Adapter Choice
- **Default**: NestJS Express (`NodeAdapter`) per specification, providing maximum ecosystem compatibility for Helmet, Swagger, Supertest, and middleware.
- **Upgrade Path**: Controllers, guards, interceptors, and filters avoid Express-specific coupling outside thin adapter wrappers so switching to Fastify can be benchmarked cleanly in Phase 7 if throughput profiling warrants it.

---

## 3. Multi-Tenant Data Isolation Architecture

### 3.1 Logical Isolation Model
- **Shared database, shared schema, shared tables** with mandatory `tenant_id UUID NOT NULL` on every tenant-owned table and `branch_id UUID` on branch-scoped records.
- **Standard Base Columns** on all tenant tables:
  - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
  - `tenant_id UUID NOT NULL REFERENCES tenants(id)`
  - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
  - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- **Composite Foreign Keys**: Cross-table references within tenant boundaries use `(tenant_id, entity_id)` composite keys where appropriate so PostgreSQL itself rejects accidental cross-tenant links.

### 3.2 Defense-in-Depth (4 Layers)
1. **Verified Identity & Membership Derivation**:
   - JWT verified server-side via Supabase JWKS / JWT secret.
   - `user_id` comes strictly from verified `sub` claim.
   - Active `tenant_id` and `branch_id` are resolved and validated server-side against `tenant_memberships`, `user_branch_access`, and `tenants.status`. Client-supplied `tenant_id`, `branch_id`, `role_id`, or `permissions` in request bodies are ignored/rejected.
2. **Application-Layer Query Scoping**:
   - All repository queries explicitly include `eq(table.tenantId, ctx.tenantId)` (and `branchId` filtering when user access is branch-restricted).
3. **PostgreSQL Row Level Security (RLS) with Transaction-Local Context**:
   - Every tenant-scoped DB operation runs inside `DatabaseService.withTenantContext(ctx, fn)`, which opens a transaction and executes:
     ```sql
     SELECT set_config('app.current_tenant_id', $1, true);
     SELECT set_config('app.current_user_id', $2, true);
     SELECT set_config('app.is_super_admin', $3, true);
     ```
   - `is_local = true` guarantees settings apply **only to the active transaction** and cannot bleed across pooled connections (`pg.Pool` or PgBouncer).
   - Runtime DB role has `NOSUPERUSER NOBYPASSRLS`.
4. **Automated Cross-Tenant Security Testing**:
   - Integration tests verify Tenant A cannot read, mutate, or reference Tenant B records by ID substitution, header spoofing, or direct SQL without tenant context.

---

## 4. Module Boundaries & Dependency Rules

```text
Core Infrastructure (Global / Shared):
  ConfigModule -> Telemetry -> LoggerModule (Pino) -> DatabaseModule (Drizzle) -> RedisModule -> QueueModule (BullMQ) -> StorageModule

Domain Modules (No circular dependencies):
  AuditLogsModule (immutable append-only DB trigger + service)
  AuthModule -> UsersModule, TenantsModule, RolesModule, PermissionsModule (includes platform_admins & MFA aal2 guard)
  SubscriptionsModule -> TenantsModule (DB-backed limits, feature entitlements, Redis API quota enforcement)
  AdminModule -> Platform governance (/api/v1/admin/* + /api/v1/webhooks/billing/:provider with HMAC verification & idempotency)
  BranchesModule -> TenantsModule, SubscriptionsModule
  ProductsModule -> BranchesModule, AuditLogsModule
  InventoryModule -> ProductsModule, BranchesModule, AuditLogsModule
  CustomersModule -> BranchesModule, AuditLogsModule
  SalesModule -> CustomersModule, InventoryModule, ProductsModule, AccountingModule, AuditLogsModule
  GoldLoansModule -> CustomersModule, BranchesModule, AccountingModule, AuditLogsModule
  SchemesModule -> CustomersModule, BranchesModule, AccountingModule, AuditLogsModule
  AccountingModule -> BranchesModule, AuditLogsModule
  ReportsModule -> Read-only query repositories across domains
  NotificationsModule -> QueueModule (BullMQ producers & workers)
  AdminModule -> Platform-level Super Admin orchestration
```

Each module follows the internal layout:
- `*.module.ts`
- `*.controller.ts` (HTTP routing, Swagger decorators, DTO validation only — zero business logic)
- `*.service.ts` (Domain logic, decimal arithmetic, transaction orchestration)
- `*.repository.ts` (Drizzle SQL queries, row locking, index-friendly projections)
- `dto/*.dto.ts` (Zod schemas + inferred TypeScript types)
- `__tests__/*.spec.ts` (Unit & integration specs)

---

## 5. Financial & Inventory Correctness Design

- **Monetary & Weight Types**:
  - Currency: `NUMERIC(18, 4)`
  - Metal Weights (grams): `NUMERIC(12, 4)`
  - Purity / Interest / Tax Rates: `NUMERIC(8, 4)`
  - Timestamps: `TIMESTAMPTZ` (UTC stored; tenant timezone metadata in `tenant_settings`)
- **Decimal-Safe Arithmetic**:
  - All financial, tax (GST), making-charge, interest, and valuation calculations use `decimal.js` with explicit rounding rules (`ROUND_HALF_UP`). JavaScript `number` is prohibited for money/weight computation.
- **Immutability & Reversible Adjustments**:
  - Financial postings (`invoices`, `payments`, `journal_entries`, `gold_loan_transactions`, `scheme_installments`, `stock_movements`) are append-only. Cancellations/refunds emit contra records inside ACID transactions.
- **Concurrency & Idempotency**:
  - `Idempotency-Key` header required on financial creation/payment endpoints, backed by `(tenant_id, method_path, idempotency_key)` unique records with payload hash validation.
  - Pessimistic row locking (`SELECT ... FOR UPDATE`) on branch stock rows, loan balances, and sequential document counters (`document_sequences`).

---

## 6. High-Volume Data & Caching Strategy

- **Barcode Lookup (Millions of Rows)**:
  - Composite unique index `(tenant_id, barcode)` for exact-match index lookup (< 5ms DB target). Never load catalogs into memory.
- **Composite Time-Series Indexes**:
  - `(tenant_id, branch_id, created_at DESC)` on high-volume transactional tables (`invoices`, `stock_movements`, `gold_loans`, `audit_logs`).
- **Redis Caching Policy**:
  - **Cacheable (with explicit invalidation)**: Gold/silver daily rates, tenant profile/settings, subscription feature flags, RBAC permission sets, rate-limit counters.
  - **Never Cached as Source of Truth**: Customer balances, loan outstanding principal/interest, stock quantities, accounting ledger balances.
- **Background Jobs (BullMQ)**:
  - Async PDF generation, WhatsApp/SMS/Email delivery, scheduled EMI/loan reminders, heavy CSV/Excel exports. Exponential backoff + deterministic job IDs + DLQ monitoring.

---

## 7. API Standards

- **Prefix**: `/api/v1`
- **Unified Response Envelope**:
  ```json
  {
    "success": true,
    "message": "Operation successful",
    "data": {},
    "meta": {
      "requestId": "req_...",
      "timestamp": "2026-12-10T08:30:00.000Z"
    }
  }
  ```
- **Error Envelope**:
  ```json
  {
    "success": false,
    "message": "Validation failed",
    "error": {
      "code": "VALIDATION_ERROR",
      "details": []
    },
    "meta": {
      "requestId": "req_...",
      "timestamp": "2026-12-10T08:30:00.000Z"
    }
  }
  ```
- **Validation**: Consistent **Zod** schemas via global `ZodValidationPipe`, integrated with OpenAPI/Swagger.
