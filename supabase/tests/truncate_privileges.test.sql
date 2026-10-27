-- pgTAP tests for 20261018150000_restrict_truncate_privileges.sql.
-- Run locally with: npx supabase test db
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(12);

-- ─── T1. No API-facing role can truncate an existing public table ────────────
SELECT ok(
  (SELECT count(*) FROM pg_tables WHERE schemaname = 'public') > 0,
  'the public schema has tables (T1 checks are not vacuous)'
);
SELECT is_empty(
  $$SELECT c.relname
    FROM pg_class AS c
    JOIN pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND has_table_privilege('anon', c.oid, 'TRUNCATE')$$,
  'anon has TRUNCATE on no public table'
);
SELECT is_empty(
  $$SELECT c.relname
    FROM pg_class AS c
    JOIN pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND has_table_privilege('authenticated', c.oid, 'TRUNCATE')$$,
  'authenticated has TRUNCATE on no public table'
);

-- ─── T2. Other privileges are unchanged ──────────────────────────────────────
SELECT ok(
  has_table_privilege('service_role', 'public.items', 'TRUNCATE'),
  'service_role keeps TRUNCATE on public.items'
);
SELECT ok(
  has_table_privilege('authenticated', 'public.items', 'SELECT'),
  'authenticated keeps SELECT on public.items'
);
SELECT ok(
  has_table_privilege('authenticated', 'public.items', 'INSERT'),
  'authenticated keeps INSERT on public.items'
);
SELECT ok(
  has_table_privilege('authenticated', 'public.items', 'UPDATE'),
  'authenticated keeps UPDATE on public.items'
);
SELECT ok(
  has_table_privilege('authenticated', 'public.items', 'DELETE'),
  'authenticated keeps DELETE on public.items'
);

-- ─── T3. Tables created later by postgres do not grant TRUNCATE ──────────────
-- Migrations run as postgres; the default privileges apply to that role only.
SET LOCAL ROLE postgres;
CREATE TABLE public.truncate_privileges_probe (id int);
RESET ROLE;

SELECT ok(
  NOT has_table_privilege('anon', 'public.truncate_privileges_probe', 'TRUNCATE'),
  'new table: anon has no TRUNCATE'
);
SELECT ok(
  NOT has_table_privilege('authenticated', 'public.truncate_privileges_probe', 'TRUNCATE'),
  'new table: authenticated has no TRUNCATE'
);
SELECT ok(
  has_table_privilege('authenticated', 'public.truncate_privileges_probe', 'SELECT'),
  'new table: authenticated still receives the other default privileges'
);
SELECT ok(
  has_table_privilege('service_role', 'public.truncate_privileges_probe', 'TRUNCATE'),
  'new table: service_role keeps TRUNCATE'
);

SELECT * FROM finish();
ROLLBACK;
