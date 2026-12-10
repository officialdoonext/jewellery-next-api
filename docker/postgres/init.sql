-- ==============================================================================
-- Gamanext Jewellery ERP - PostgreSQL Initialization
-- Creates extensions, test database, and least-privilege non-superuser app role
-- with NOBYPASSRLS so Row Level Security policies are strictly enforced.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'gamanext_app') THEN
    CREATE ROLE gamanext_app WITH
      LOGIN
      PASSWORD 'gamanext_app_dev_password'
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOREPLICATION
      NOBYPASSRLS;
  END IF;
END
$$;

GRANT CONNECT ON DATABASE gamanext_erp TO gamanext_app;
GRANT USAGE ON SCHEMA public TO gamanext_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO gamanext_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO gamanext_app;

-- Create dedicated isolated database for automated integration tests
SELECT 'CREATE DATABASE gamanext_erp_test OWNER gamanext_admin'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'gamanext_erp_test')\gexec

\connect gamanext_erp_test
CREATE EXTENSION IF NOT EXISTS pgcrypto;
GRANT CONNECT ON DATABASE gamanext_erp_test TO gamanext_app;
GRANT USAGE ON SCHEMA public TO gamanext_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO gamanext_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO gamanext_app;
