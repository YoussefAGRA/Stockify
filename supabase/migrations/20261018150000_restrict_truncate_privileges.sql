-- ============================================================================
-- Migration: 20261018150000_restrict_truncate_privileges.sql
-- Purpose:   Remove TRUNCATE from the API-facing roles (anon, authenticated)
--            on every table of the public schema.
--
-- Row Level Security does not apply to TRUNCATE: a role holding the privilege
-- could empty a table regardless of its policies. PostgREST does not expose
-- TRUNCATE, so this is defense in depth for any direct SQL access under those
-- roles. All other table privileges and every RLS policy are left unchanged;
-- service_role and postgres keep TRUNCATE.
--
-- The default privileges are revoked for tables created by postgres, the role
-- migrations run as, so tables added by later migrations are covered too.
-- Idempotent: re-running it changes nothing.
--
-- Rollback (restores the Supabase default grants; the first statement also
-- re-grants on tables whose privileges 20261018000000 and 20260731 had revoked,
-- so list the tables explicitly if that matters):
--   GRANT TRUNCATE ON ALL TABLES IN SCHEMA public TO anon, authenticated;
--   ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
--     GRANT TRUNCATE ON TABLES TO anon, authenticated;
-- ============================================================================

REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE TRUNCATE ON TABLES FROM anon, authenticated;
