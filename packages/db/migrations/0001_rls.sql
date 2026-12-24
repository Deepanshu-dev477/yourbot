-- Row-Level Security: every tenant table is visible only for the tenant in `app.tenant_id`
-- (set per transaction by withTenant()). See docs/DATABASE.md §4.
-- Unset setting → NULL → no rows. The app role must NOT own these tables (owners bypass RLS).

CREATE OR REPLACE FUNCTION yb_current_tenant() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;
--> statement-breakpoint
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON tenants USING (id = yb_current_tenant()) WITH CHECK (id = yb_current_tenant());
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['users','api_keys','widget_settings','documents','chunks',
                           'conversations','messages','feedback','usage_daily'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = yb_current_tenant()) '
                   'WITH CHECK (tenant_id = yb_current_tenant())', t);
  END LOOP;
END $$;
--> statement-breakpoint
-- Lookups that happen before the tenant is known. SECURITY DEFINER runs as the owner (bypasses
-- RLS) but each returns only the rows matching its exact argument.
CREATE OR REPLACE FUNCTION yb_resolve_public_key(p_public_key text)
  RETURNS TABLE (id uuid, tenant_id uuid, secret_key_hash text, allowed_origins text[], revoked_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT k.id, k.tenant_id, k.secret_key_hash, k.allowed_origins, k.revoked_at
    FROM api_keys k WHERE k.public_key = p_public_key LIMIT 1
  $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION yb_memberships_for_email(p_email text)
  RETURNS TABLE (tenant_id uuid, tenant_name text, role text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT u.tenant_id, t.name, u.role
    FROM users u JOIN tenants t ON t.id = u.tenant_id
    WHERE u.email = lower(p_email)
    ORDER BY u.created_at
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION yb_resolve_public_key(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION yb_memberships_for_email(text) FROM PUBLIC;
--> statement-breakpoint
-- Least-privilege app role: DML only, no DDL. Created by docker/init-roles.sql locally, or by
-- hand in Neon. Skipped when the role doesn't exist.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'yourbot_app') THEN
    GRANT USAGE ON SCHEMA public TO yourbot_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO yourbot_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO yourbot_app;
    GRANT EXECUTE ON FUNCTION yb_current_tenant(), yb_resolve_public_key(text), yb_memberships_for_email(text)
      TO yourbot_app;
  END IF;
END $$;
