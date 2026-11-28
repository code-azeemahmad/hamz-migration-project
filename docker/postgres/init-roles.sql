-- Local PostgreSQL role bootstrap (HM-004 Condition 8: separate migration_owner and app_user).
-- Local development passwords only; never use in staging or production.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hamz_app') THEN
        CREATE ROLE hamz_app LOGIN PASSWORD 'hamz_app_local_only';
    END IF;
END
$$;

GRANT CONNECT ON DATABASE hamz_local TO hamz_app;
GRANT USAGE ON SCHEMA public TO hamz_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO hamz_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO hamz_app;
