# Gamanext Jewellery ERP — Security Architecture

## 1. Threat Model & Security Guarantees

| Threat | Mitigation |
|---|---|
| Cross-tenant data access (IDOR / forged `tenant_id`) | Server-side membership derivation from verified JWT `sub`; composite `(tenant_id, id)` queries; PostgreSQL RLS with transaction-local `set_config(..., true)`. |
| Cross-branch unauthorized access | `user_branch_access` check enforced in `BranchAccessGuard` + repository `branch_id` predicates; only `Business Owner` / authorized tenant-wide roles bypass branch restriction. |
| Connection pool context leakage | Never use session-level `SET`. All RLS context uses `set_config(..., true)` (transaction-local) inside `db.transaction()`. |
| Super Admin vs Tenant privilege escalation | `Super Admin` identity verified against dedicated `platform_users` table; tenant endpoints reject platform-only tokens without tenant membership, and `/admin/*` rejects tenant users. |
| Duplicate financial transactions / race conditions | Mandatory `Idempotency-Key` on financial mutations + `SELECT ... FOR UPDATE` row locks on stock, sequences, and loan balances. |
| Floating-point rounding fraud/drift | `decimal.js` arithmetic + PostgreSQL `NUMERIC` columns; strict rounding rules. |
| Token forgery / expired sessions | Server-side Supabase JWT verification using JWKS (`RS256`/`ES256`) or HS256 secret, `iss`/`aud`/`exp` validation, plus account suspension & session revocation checks. |
| Sensitive data exposure in logs/errors | Pino log redaction (`authorization`, `cookie`, `password`, `token`, `secret`, `supabaseServiceRoleKey`); global exception filter strips internal DB/stack errors in production. |

---

## 2. Authentication & Session Security

1. **Supabase Auth Verification**:
   - Access tokens passed via `Authorization: Bearer <jwt>`.
   - Verified server-side using `jose` (`createRemoteJWKSet` for Supabase JWKS endpoint or HMAC verification when HS256 secret is configured).
   - Validates `exp`, `nbf`, `iss` (`${SUPABASE_URL}/auth/v1`), and `aud` (`authenticated`).
2. **MFA Enforcement**:
   - JWT `aal` claim checked for `aal2` on `Super Admin` operations, `Business Owner` sensitive settings, and high-value financial approvals / gold release actions (configurable per policy).
3. **Account Suspension & Session Management**:
   - Server-side check on `users.status` and `tenant_memberships.status` (`ACTIVE`, `SUSPENDED`, `INVITED`) ensures suspended users are blocked immediately even before JWT expiry.

---

## 3. Authorization (RBAC + Module + Branch Matrix)

### Default Roles
1. `SUPER_ADMIN` (Platform level only)
2. `BUSINESS_OWNER` (All branches of owned tenant)
3. `GENERAL_MANAGER`
4. `BRANCH_MANAGER`
5. `ACCOUNTANT`
6. `SALESPERSON`
7. `LOAN_OFFICER`
8. `GOLD_APPRAISER`
9. `SCHEME_MANAGER`
10. `CASHIER`
11. `INVENTORY_MANAGER`

### Permission Actions
`view`, `create`, `edit`, `delete`, `approve`, `cancel`, `export`, `print` scoped per module (e.g., `sales:approve`, `gold_loans:release`, `accounting:view`).

### Critical Segregation of Duties
- Gold loan release requires both verified financial settlement AND authorized approval (`gold_loans:approve`).
- Invoice cancellation creates an audited contra entry requiring `sales:cancel`.

---

## 4. Database Security

- **Least-Privilege Runtime Role**: Application connects with a non-superuser PostgreSQL role (`gamanext_app` with `NOSUPERUSER NOBYPASSRLS`). Schema migrations run using a separate migration credential (`DATABASE_MIGRATION_URL`).
- **Parameterized Queries**: Drizzle ORM generates parameterized prepared statements exclusively; raw string interpolation in SQL is forbidden.
- **RLS Policy Pattern** (Phase 2 implementation):
  ```sql
  ALTER TABLE <table> ENABLE ROW LEVEL SECURITY;
  ALTER TABLE <table> FORCE ROW LEVEL SECURITY;

  CREATE POLICY tenant_isolation_policy ON <table>
    USING (
      current_setting('app.is_super_admin', true) = 'true'
      OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    )
    WITH CHECK (
      current_setting('app.is_super_admin', true) = 'true'
      OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    );
  ```

---

## 5. Transport, API & Upload Security

- **HTTP Security Headers**: `helmet` enabled with strict CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`.
- **HTTPS Enforcement**: Production environment validates `NODE_ENV=production` behind TLS proxy (`trust proxy` configurable) and rejects insecure HTTP when `ENFORCE_HTTPS=true`.
- **CORS Allowlist**: Explicit `CORS_ORIGINS` comma-separated allowlist validated at startup; wildcard `*` rejected when credentials are enabled.
- **Rate Limiting**: Redis-backed `@nestjs/throttler` with global baseline + tighter limits on `/auth/*` and `/onboarding/*`.
- **File Uploads**: Storage abstraction validates allowed MIME types, file extensions, magic bytes, max byte size, and isolates keys under `tenants/{tenantId}/{module}/{uuid}`.
- **Secrets Management**: Zod environment validation at startup fails fast if required secrets are missing or weak in production. Service role keys never leave backend config.
