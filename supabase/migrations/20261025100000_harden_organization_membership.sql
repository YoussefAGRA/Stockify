-- ============================================================================
-- Migration: 20261025100000_harden_organization_membership.sql
-- Purpose:   Make organization members and invitations safe to manage from the
--            application (Settings > Users and the /invite acceptance page).
--
--   1. Membership helpers and RPCs are no longer executable by anon. They were
--      only revoked from PUBLIC, but Supabase grants EXECUTE on new functions to
--      anon directly, so anon could probe memberships and roles by user id.
--   2. organization_members: rows are created only by the SECURITY DEFINER RPCs
--      (create_organization_with_admin, accept_organization_invitation). Admins
--      can no longer insert an arbitrary user_id, and may only update role and
--      status; user_id is immutable (privilege + trigger).
--   3. organization_invitations: created and revoked only through RPCs, and
--      token_hash is no longer readable by the API roles.
--   4. revoke_organization_invitation(uuid): admin-only, pending -> revoked.
--   5. list_organization_members(uuid): admin-only listing with email and name,
--      which the client cannot otherwise read (auth.users).
--   6. accept_organization_invitation(text): additionally requires a confirmed
--      email, so an unconfirmed account registered with the invited address
--      cannot take over the invitation.
--
-- The last-active-admin trigger (20261018000000) is unchanged and still guards
-- every demotion and deactivation. No data is modified.
--
-- Rollback:
--   GRANT EXECUTE ON FUNCTION <the functions of section 1> TO anon;
--   GRANT INSERT, UPDATE ON public.organization_members TO authenticated;
--   GRANT INSERT, UPDATE, SELECT ON public.organization_invitations TO authenticated;
--   recreate the policies "Org admins can insert members",
--     "Org admins can insert invitations", "Org admins can update invitations"
--     from 20261018000000;
--   DROP TRIGGER trg_org_members_user_immutable ON public.organization_members;
--   DROP FUNCTION public.prevent_member_user_change(),
--     public.revoke_organization_invitation(uuid),
--     public.list_organization_members(uuid);
--   recreate accept_organization_invitation(text) from 20261018000000.
-- ============================================================================

-- ─── 1. No anon access to membership helpers and RPCs ───────────────────────
REVOKE EXECUTE ON FUNCTION public.is_org_member(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.has_org_role(uuid, uuid, public.app_role[]) FROM anon;
REVOKE EXECUTE ON FUNCTION public.has_org_role(uuid, uuid, public.app_role) FROM anon;
REVOKE EXECUTE ON FUNCTION public.shares_active_org(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.create_organization_with_admin(text, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.create_organization_invitation(uuid, text, public.app_role, text, integer) FROM anon;
REVOKE EXECUTE ON FUNCTION public.accept_organization_invitation(text) FROM anon;

-- ─── 2. organization_members: no direct inserts, only role/status updates ───
DROP POLICY IF EXISTS "Org admins can insert members" ON public.organization_members;

REVOKE INSERT, UPDATE ON TABLE public.organization_members FROM authenticated;
GRANT UPDATE (role, status) ON TABLE public.organization_members TO authenticated;

CREATE OR REPLACE FUNCTION public.prevent_member_user_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'member_user_id_immutable: a membership cannot be reassigned to another user'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_member_user_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_org_members_user_immutable ON public.organization_members;
CREATE TRIGGER trg_org_members_user_immutable
  BEFORE UPDATE ON public.organization_members
  FOR EACH ROW EXECUTE FUNCTION public.prevent_member_user_change();

-- ─── 3. organization_invitations: RPC-only writes, token_hash not readable ──
DROP POLICY IF EXISTS "Org admins can insert invitations" ON public.organization_invitations;
DROP POLICY IF EXISTS "Org admins can update invitations" ON public.organization_invitations;

REVOKE INSERT, UPDATE, SELECT ON TABLE public.organization_invitations FROM authenticated;
GRANT SELECT (
  id, organization_id, email, role, status, invited_by,
  expires_at, accepted_at, accepted_by, created_at
) ON TABLE public.organization_invitations TO authenticated;

-- ─── 4. Revoke a pending invitation ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.revoke_organization_invitation(p_invitation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_inv     public.organization_invitations;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'unauthenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inv
  FROM public.organization_invitations oi
  WHERE oi.id = p_invitation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'invitation_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.has_org_role(v_user_id, v_inv.organization_id, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'forbidden_not_org_admin' USING ERRCODE = '42501';
  END IF;

  IF v_inv.status <> 'pending' THEN
    RAISE EXCEPTION 'invitation_not_pending: current status is %', v_inv.status
      USING ERRCODE = '23514';
  END IF;

  UPDATE public.organization_invitations
  SET status = 'revoked'
  WHERE id = v_inv.id;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_organization_invitation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_organization_invitation(uuid) TO authenticated;

-- ─── 5. List the members of an organization (admins only) ───────────────────
CREATE OR REPLACE FUNCTION public.list_organization_members(p_organization_id uuid)
RETURNS TABLE (
  member_id  uuid,
  user_id    uuid,
  role       public.app_role,
  status     text,
  joined_at  timestamptz,
  full_name  text,
  email      text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  v_user_id uuid;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'unauthenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.has_org_role(v_user_id, p_organization_id, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'forbidden_not_org_admin' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT om.id,
         om.user_id,
         om.role,
         om.status,
         om.joined_at,
         nullif(trim(p.full_name), ''),
         u.email::text
  FROM public.organization_members om
  JOIN auth.users u ON u.id = om.user_id
  LEFT JOIN public.profiles p ON p.id = om.user_id
  WHERE om.organization_id = p_organization_id
  ORDER BY om.status, om.joined_at;
END;
$$;

REVOKE ALL ON FUNCTION public.list_organization_members(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_organization_members(uuid) TO authenticated;

-- ─── 6. Accepting an invitation requires a confirmed email ──────────────────
-- Same body as 20261018000000, plus the email_confirmed_at check.
CREATE OR REPLACE FUNCTION public.accept_organization_invitation(
  p_token_hash text
)
RETURNS public.organization_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id         uuid;
  v_user_email      text;
  v_email_confirmed boolean;
  v_clean_hash      text;
  v_inv             public.organization_invitations;
  v_member          public.organization_members;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'unauthenticated' USING ERRCODE = '42501';
  END IF;

  v_clean_hash := lower(trim(coalesce(p_token_hash, '')));
  IF length(v_clean_hash) <> 64 OR v_clean_hash !~ '^[0-9a-f]+$' THEN
    RAISE EXCEPTION 'invalid_invitation_token' USING ERRCODE = '22023';
  END IF;

  SELECT lower(trim(u.email)), u.email_confirmed_at IS NOT NULL
  INTO v_user_email, v_email_confirmed
  FROM auth.users u
  WHERE u.id = v_user_id;

  IF v_user_email IS NULL THEN
    RAISE EXCEPTION 'user_email_not_found' USING ERRCODE = '42501';
  END IF;

  IF NOT v_email_confirmed THEN
    RAISE EXCEPTION 'email_not_confirmed' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inv
  FROM public.organization_invitations oi
  WHERE oi.token_hash = v_clean_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'invitation_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_inv.status <> 'pending' THEN
    RAISE EXCEPTION 'invitation_not_pending: current status is %', v_inv.status
      USING ERRCODE = '23514';
  END IF;

  IF v_inv.expires_at <= now() THEN
    RAISE EXCEPTION 'invitation_expired' USING ERRCODE = '23514';
  END IF;

  IF lower(trim(v_inv.email)) <> v_user_email THEN
    RAISE EXCEPTION 'invitation_email_mismatch' USING ERRCODE = '42501';
  END IF;

  -- Insert membership or reactivate an inactive membership (never demotes an already active member)
  INSERT INTO public.organization_members (
    organization_id,
    user_id,
    role,
    status,
    invited_by
  )
  VALUES (
    v_inv.organization_id,
    v_user_id,
    v_inv.role,
    'active',
    v_inv.invited_by
  )
  ON CONFLICT (organization_id, user_id) DO UPDATE
    SET role = CASE
                 WHEN public.organization_members.status = 'inactive' THEN EXCLUDED.role
                 ELSE public.organization_members.role
               END,
        status = 'active',
        invited_by = EXCLUDED.invited_by
  RETURNING * INTO v_member;

  UPDATE public.organization_invitations
  SET status = 'accepted',
      accepted_at = now(),
      accepted_by = v_user_id
  WHERE id = v_inv.id;

  UPDATE public.profiles
  SET active_organization_id = COALESCE(active_organization_id, v_inv.organization_id)
  WHERE id = v_user_id;

  RETURN v_member;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_organization_invitation(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_organization_invitation(text) TO authenticated;
