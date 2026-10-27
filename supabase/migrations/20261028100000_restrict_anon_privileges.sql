-- ============================================================================
-- Migration: 20261028100000_restrict_anon_privileges.sql
-- Purpose:   Lot A of the PR #5 remediation (AUD01-006, AUD01-003).
--
--   1. anon loses INSERT, UPDATE and DELETE on every table of the public
--      schema. Every one of these tables has RLS enabled and no policy for
--      anon, so no anonymous write ever succeeded: this is defense in depth.
--      Signing up writes public.profiles through the handle_new_user trigger
--      (SECURITY DEFINER), not through anon. SELECT is kept: RLS returns no
--      row to anon, and check_email_confirmed_status (anon) reads through
--      SECURITY DEFINER.
--   2. The default privileges of postgres (the role migrations run as and the
--      owner of every public table) stop granting INSERT, UPDATE and DELETE to
--      anon on tables created later.
--      Limit: the default privileges of supabase_admin still grant them, and
--      postgres is not allowed to change them ("permission denied to change
--      default privileges"). A table created by supabase_admin would inherit
--      anon writes; supabase/tests/anon_privileges.test.sql fails if any
--      public table grants them again, whoever created it.
--   3. has_role(uuid, app_role) and has_role(text[]) read the legacy
--      user_roles table. No policy, function, test or client code calls them
--      any more (organization roles use has_org_role), and the uuid overload
--      let any caller test the role of an arbitrary user id. EXECUTE is
--      revoked from anon and authenticated; the functions stay in place.
--   4. prevent_last_org_admin_removal() is a trigger function: the API roles
--      never need to call it (triggers fire regardless of EXECUTE).
--
-- Not changed: SELECT privileges, RLS policies, service_role privileges, the
-- privileges of authenticated on tables, check_email_confirmed_status and the
-- functions of the signup and email verification flow.
--
-- Rollback:
--   GRANT INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon;
--   ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
--     GRANT INSERT, UPDATE, DELETE ON TABLES TO anon;
--   GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role),
--     public.has_role(text[]) TO anon, authenticated;
--   GRANT EXECUTE ON FUNCTION public.prevent_last_org_admin_removal() TO anon, authenticated;
-- (the first statement also re-grants on tables whose anon privileges were
-- revoked earlier, such as organizations; list the tables if that matters)
-- ============================================================================

-- ─── 1. Existing tables ─────────────────────────────────────────────────────
REVOKE INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public FROM anon;

-- ─── 2. Tables created later by postgres ────────────────────────────────────
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE INSERT, UPDATE, DELETE ON TABLES FROM anon;

-- ─── 3. Legacy role helpers ─────────────────────────────────────────────────
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.has_role(text[]) FROM PUBLIC, anon, authenticated;

-- ─── 4. Trigger function ────────────────────────────────────────────────────
REVOKE EXECUTE ON FUNCTION public.prevent_last_org_admin_removal() FROM PUBLIC, anon, authenticated;
