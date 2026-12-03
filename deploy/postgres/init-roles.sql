-- Archive-Documents PostgreSQL 16 Role-Separation Initialization Script (T009)
-- Executed automatically by postgres:16-alpine (/docker-entrypoint-initdb.d) or via psql
-- with environment variables:
--   POSTGRES_DB                 - Target database name
--   POSTGRES_USER               - Dedicated Migration / Admin DB role (owns schema & runs Alembic)
--   POSTGRES_RUNTIME_USER       - Least-privilege Runtime DB role (used exclusively by FastAPI)
--   POSTGRES_RUNTIME_PASSWORD   - Runtime DB role password (injected at runtime; NEVER hardcoded)
--
-- Security Guarantees (Constitution Principle IV, FR-002, FR-033):
-- 1. Zero hardcoded passwords or credentials in this file.
-- 2. Runtime DB role has LOGIN only (NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOINHERIT, NOREPLICATION).
-- 3. PUBLIC schema creation and database privileges are revoked from PUBLIC.
-- 4. When application tables exist, Runtime DB role receives SELECT/INSERT ONLY on audit_logs
--    and document_versions (no UPDATE, DELETE, or TRUNCATE), paired with DB immutability triggers.

\set ON_ERROR_STOP on

\getenv db_name POSTGRES_DB
\getenv migration_user POSTGRES_USER
\getenv runtime_user POSTGRES_RUNTIME_USER
\getenv runtime_password POSTGRES_RUNTIME_PASSWORD

SELECT set_config('archive.db_name', :'db_name', false);
SELECT set_config('archive.migration_user', :'migration_user', false);
SELECT set_config('archive.runtime_user', :'runtime_user', false);
SELECT set_config('archive.runtime_password', :'runtime_password', false);

DO $$
DECLARE
    v_db_name text := nullif(btrim(current_setting('archive.db_name', true)), '');
    v_migration_user text := nullif(btrim(current_setting('archive.migration_user', true)), '');
    v_runtime_user text := nullif(btrim(current_setting('archive.runtime_user', true)), '');
    v_runtime_password text := nullif(btrim(current_setting('archive.runtime_password', true)), '');
BEGIN
    IF v_db_name IS NULL THEN
        RAISE EXCEPTION 'POSTGRES_DB environment variable must be set';
    END IF;

    IF v_migration_user IS NULL THEN
        RAISE EXCEPTION 'POSTGRES_USER (migration role) environment variable must be set';
    END IF;

    IF v_runtime_user IS NULL OR v_runtime_password IS NULL THEN
        RAISE EXCEPTION 'POSTGRES_RUNTIME_USER and POSTGRES_RUNTIME_PASSWORD environment variables must be set';
    END IF;

    IF v_runtime_user = v_migration_user THEN
        RAISE EXCEPTION 'POSTGRES_RUNTIME_USER (%) must be distinct from POSTGRES_USER (%)',
            v_runtime_user, v_migration_user;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_runtime_user) THEN
        EXECUTE format(
            'CREATE ROLE %I WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION',
            v_runtime_user,
            v_runtime_password
        );
    ELSE
        EXECUTE format(
            'ALTER ROLE %I WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION',
            v_runtime_user,
            v_runtime_password
        );
    END IF;

    -- Harden PUBLIC defaults so only explicitly granted least-privilege rights apply.
    EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', v_db_name);
    REVOKE CREATE ON SCHEMA public FROM PUBLIC;

    -- Ensure Migration/Admin role owns full DDL access on database and public schema.
    EXECUTE format('GRANT ALL PRIVILEGES ON DATABASE %I TO %I', v_db_name, v_migration_user);
    EXECUTE format('GRANT ALL PRIVILEGES ON SCHEMA public TO %I', v_migration_user);

    -- Grant least-privilege connection & schema usage to Runtime DB role (zero DDL).
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I', v_db_name, v_runtime_user);
    EXECUTE format('GRANT USAGE ON SCHEMA public TO %I', v_runtime_user);

    -- Ensure default privileges for tables created by the migration role never auto-grant
    -- destructive rights; per-table least-privilege grants are enforced explicitly in migrations.
    EXECUTE format(
        'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC',
        v_migration_user
    );
    EXECUTE format(
        'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON TABLES FROM %I',
        v_migration_user,
        v_runtime_user
    );

    -- Idempotent safeguard if script is re-run after migrations have created audit_logs / document_versions.
    IF to_regclass('public.audit_logs') IS NOT NULL THEN
        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.audit_logs FROM PUBLIC');
        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.audit_logs FROM %I', v_runtime_user);
        EXECUTE format('GRANT SELECT, INSERT ON TABLE public.audit_logs TO %I', v_runtime_user);
    END IF;

    IF to_regclass('public.document_versions') IS NOT NULL THEN
        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.document_versions FROM PUBLIC');
        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.document_versions FROM %I', v_runtime_user);
        EXECUTE format('GRANT SELECT, INSERT ON TABLE public.document_versions TO %I', v_runtime_user);
    END IF;
END
$$;
