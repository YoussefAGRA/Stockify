-- pgTAP: privileges of the anon role on the public schema (AUD01-006) and of
-- the API roles on legacy / trigger functions (AUD01-003).
-- See supabase/migrations/20261028100000_restrict_anon_privileges.sql.
-- Run locally with: npx supabase test db
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(27);

-- ─── Fixtures (as postgres): one organization with a single admin ──────────
INSERT INTO auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
VALUES ('5a000000-0000-4000-8000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        'anon-priv-admin@anon.test', now(), '{"full_name":"Anon Priv Admin"}', now(), now());
INSERT INTO public.organizations (id, name, slug, created_by)
VALUES ('5b000000-0000-4000-8000-00000000000a', 'Anon Priv Org', 'anon-priv-org', '5a000000-0000-4000-8000-0000000000a1');
INSERT INTO public.organization_members (organization_id, user_id, role, status)
VALUES ('5b000000-0000-4000-8000-00000000000a', '5a000000-0000-4000-8000-0000000000a1', 'admin', 'active');
INSERT INTO public.categories (id, organization_id, name)
VALUES ('5c000000-0000-4000-8000-0000000000a1', '5b000000-0000-4000-8000-00000000000a', 'Anon Priv Cat');

-- ─── P1. Existing tables: anon has no write privilege ───────────────────────
SELECT is_empty(
  $$SELECT c.relname || ':' || p.priv
    FROM pg_class c
    CROSS JOIN unnest(ARRAY['INSERT', 'UPDATE', 'DELETE']) AS p(priv)
    WHERE c.relnamespace = 'public'::regnamespace
      AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
      AND has_table_privilege('anon', c.oid, p.priv)$$,
  'P1 anon has no INSERT, UPDATE or DELETE on any public table or view'
);
SELECT ok(has_table_privilege('anon', 'public.items', 'SELECT'), 'P1 anon keeps SELECT on public.items (rows filtered by RLS)');
SELECT ok(has_table_privilege('anon', 'public.profiles', 'SELECT'), 'P1 anon keeps SELECT on public.profiles (rows filtered by RLS)');
SELECT ok(
  has_table_privilege('authenticated', 'public.items', 'INSERT')
  AND has_table_privilege('authenticated', 'public.items', 'UPDATE')
  AND has_table_privilege('authenticated', 'public.items', 'DELETE'),
  'P1 authenticated keeps INSERT, UPDATE, DELETE on public.items'
);
SELECT ok(
  has_table_privilege('service_role', 'public.items', 'INSERT')
  AND has_table_privilege('service_role', 'public.items', 'UPDATE')
  AND has_table_privilege('service_role', 'public.items', 'DELETE')
  AND has_table_privilege('service_role', 'public.items', 'TRUNCATE'),
  'P1 service_role keeps INSERT, UPDATE, DELETE, TRUNCATE on public.items'
);
SELECT is_empty(
  $$SELECT c.relname FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND NOT c.relrowsecurity$$,
  'P1 RLS still enabled on every public table'
);

-- ─── P2. Tables created later by postgres (default privileges) ──────────────
SET LOCAL ROLE postgres;
CREATE TABLE public.anon_privileges_probe (id int);
RESET ROLE;
SELECT ok(
  NOT has_table_privilege('anon', 'public.anon_privileges_probe', 'INSERT')
  AND NOT has_table_privilege('anon', 'public.anon_privileges_probe', 'UPDATE')
  AND NOT has_table_privilege('anon', 'public.anon_privileges_probe', 'DELETE'),
  'P2 new postgres table: anon has no INSERT, UPDATE or DELETE'
);
SELECT ok(has_table_privilege('anon', 'public.anon_privileges_probe', 'SELECT'), 'P2 new postgres table: anon keeps SELECT');
SELECT ok(
  has_table_privilege('authenticated', 'public.anon_privileges_probe', 'INSERT')
  AND has_table_privilege('authenticated', 'public.anon_privileges_probe', 'UPDATE')
  AND has_table_privilege('authenticated', 'public.anon_privileges_probe', 'DELETE'),
  'P2 new postgres table: authenticated keeps INSERT, UPDATE, DELETE'
);
SELECT ok(
  has_table_privilege('service_role', 'public.anon_privileges_probe', 'INSERT')
  AND has_table_privilege('service_role', 'public.anon_privileges_probe', 'DELETE'),
  'P2 new postgres table: service_role keeps its privileges'
);

-- ─── P3. Functions ──────────────────────────────────────────────────────────
SELECT ok(NOT has_function_privilege('anon', 'public.has_role(uuid, public.app_role)', 'EXECUTE'), 'P3 anon cannot execute has_role(uuid, app_role)');
SELECT ok(NOT has_function_privilege('authenticated', 'public.has_role(uuid, public.app_role)', 'EXECUTE'), 'P3 authenticated cannot execute has_role(uuid, app_role)');
SELECT ok(NOT has_function_privilege('anon', 'public.has_role(text[])', 'EXECUTE'), 'P3 anon cannot execute has_role(text[])');
SELECT ok(NOT has_function_privilege('authenticated', 'public.has_role(text[])', 'EXECUTE'), 'P3 authenticated cannot execute has_role(text[])');
SELECT ok(has_function_privilege('service_role', 'public.has_role(uuid, public.app_role)', 'EXECUTE'), 'P3 service_role keeps has_role(uuid, app_role)');
SELECT ok(NOT has_function_privilege('anon', 'public.prevent_last_org_admin_removal()', 'EXECUTE'), 'P3 anon cannot execute prevent_last_org_admin_removal()');
SELECT ok(NOT has_function_privilege('authenticated', 'public.prevent_last_org_admin_removal()', 'EXECUTE'), 'P3 authenticated cannot execute prevent_last_org_admin_removal()');
SELECT ok(has_function_privilege('anon', 'public.check_email_confirmed_status(text)', 'EXECUTE'), 'P3 anon keeps check_email_confirmed_status (verify-email screen)');
SELECT ok(has_function_privilege('authenticated', 'public.is_org_member(uuid, uuid)', 'EXECUTE'), 'P3 authenticated keeps is_org_member (used by RLS policies)');

-- ─── P4. Behaviour as anon ──────────────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SET LOCAL ROLE anon;
SELECT throws_ok(
  $$INSERT INTO public.categories (organization_id, name) VALUES ('5b000000-0000-4000-8000-00000000000a', 'anon cat')$$,
  '42501', NULL, 'P4 anon insert refused (privilege)'
);
SELECT throws_ok($$UPDATE public.categories SET name = 'anon edit'$$, '42501', NULL, 'P4 anon update refused (privilege)');
SELECT throws_ok($$DELETE FROM public.categories$$, '42501', NULL, 'P4 anon delete refused (privilege)');
SELECT is((SELECT count(*)::int FROM public.categories), 0, 'P4 anon select still allowed, zero rows (RLS)');
SELECT throws_ok($$SELECT public.has_role('5a000000-0000-4000-8000-0000000000a1'::uuid, 'admin'::public.app_role)$$, '42501', NULL, 'P4 anon call to has_role refused');
SELECT is(
  public.check_email_confirmed_status('not-a-hash'),
  '{"confirmed": false, "expired": true}'::jsonb,
  'P4 anon can still call check_email_confirmed_status'
);
RESET ROLE;

-- ─── P5. Behaviour as an authenticated admin ────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"5a000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$INSERT INTO public.categories (organization_id, name) VALUES ('5b000000-0000-4000-8000-00000000000a', 'Admin cat')$$,
  'P5 admin still creates a category in own organization (privilege + RLS)'
);
SELECT throws_ok(
  $$UPDATE public.organization_members SET role = 'manager'
    WHERE organization_id = '5b000000-0000-4000-8000-00000000000a' AND user_id = '5a000000-0000-4000-8000-0000000000a1'$$,
  '23514', NULL, 'P5 last-admin trigger still fires without EXECUTE for authenticated'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
