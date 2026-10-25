-- pgTAP tests for organization members and invitations
-- (20261018000000_multi_tenant_organizations.sql + 20261025100000_harden_organization_membership.sql).
-- Run locally with: npx supabase test db
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(55);

-- ─── Fixtures (as postgres) ──────────────────────────────────────────────────
-- A: admin of org1 · M: manager of org1 · B: invitee · C: unconfirmed email
-- D: admin of org2 (outsider to org1) · E: invitee whose invitation expired
INSERT INTO auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
VALUES
  ('a0000000-0000-4000-8000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@inv.test', now(), '{"full_name":"Ada Admin"}', now(), now()),
  ('a0000000-0000-4000-8000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'manager@inv.test', now(), '{"full_name":"Max Manager"}', now(), now()),
  ('a0000000-0000-4000-8000-00000000000c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'invitee@inv.test', now(), '{}', now(), now()),
  ('a0000000-0000-4000-8000-00000000000d', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'unconfirmed@inv.test', NULL, '{}', now(), now()),
  ('a0000000-0000-4000-8000-00000000000e', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'outsider@inv.test', now(), '{}', now(), now()),
  ('a0000000-0000-4000-8000-00000000000f', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'expired@inv.test', now(), '{}', now(), now());

INSERT INTO public.organizations (id, name, slug, created_by) VALUES
  ('b0000000-0000-4000-8000-000000000001', 'Org One', 'inv-org-one', 'a0000000-0000-4000-8000-00000000000a'),
  ('b0000000-0000-4000-8000-000000000002', 'Org Two', 'inv-org-two', 'a0000000-0000-4000-8000-00000000000e');

INSERT INTO public.organization_members (id, organization_id, user_id, role, status) VALUES
  ('c0000000-0000-4000-8000-00000000000a', 'b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-00000000000a', 'admin', 'active'),
  ('c0000000-0000-4000-8000-00000000000b', 'b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-00000000000b', 'manager', 'active'),
  ('c0000000-0000-4000-8000-00000000000e', 'b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-00000000000e', 'admin', 'active');

-- ─── T1. anon cannot execute any membership function ─────────────────────────
SELECT ok(NOT has_function_privilege('anon', 'public.is_org_member(uuid, uuid)', 'execute'), 'anon cannot execute is_org_member');
SELECT ok(NOT has_function_privilege('anon', 'public.has_org_role(uuid, uuid, public.app_role[])', 'execute'), 'anon cannot execute has_org_role(app_role[])');
SELECT ok(NOT has_function_privilege('anon', 'public.has_org_role(uuid, uuid, public.app_role)', 'execute'), 'anon cannot execute has_org_role(app_role)');
SELECT ok(NOT has_function_privilege('anon', 'public.shares_active_org(uuid, uuid)', 'execute'), 'anon cannot execute shares_active_org');
SELECT ok(NOT has_function_privilege('anon', 'public.create_organization_with_admin(text, text)', 'execute'), 'anon cannot execute create_organization_with_admin');
SELECT ok(NOT has_function_privilege('anon', 'public.create_organization_invitation(uuid, text, public.app_role, text, integer)', 'execute'), 'anon cannot execute create_organization_invitation');
SELECT ok(NOT has_function_privilege('anon', 'public.accept_organization_invitation(text)', 'execute'), 'anon cannot execute accept_organization_invitation');
SELECT ok(NOT has_function_privilege('anon', 'public.list_organization_members(uuid)', 'execute'), 'anon cannot execute list_organization_members');
SELECT ok(NOT has_function_privilege('anon', 'public.revoke_organization_invitation(uuid)', 'execute'), 'anon cannot execute revoke_organization_invitation');

-- ─── T2. authenticated can execute the member RPCs ───────────────────────────
SELECT ok(has_function_privilege('authenticated', 'public.list_organization_members(uuid)', 'execute'), 'authenticated can execute list_organization_members');
SELECT ok(has_function_privilege('authenticated', 'public.revoke_organization_invitation(uuid)', 'execute'), 'authenticated can execute revoke_organization_invitation');
SELECT ok(has_function_privilege('authenticated', 'public.accept_organization_invitation(text)', 'execute'), 'authenticated can execute accept_organization_invitation');
SELECT ok(has_function_privilege('authenticated', 'public.create_organization_invitation(uuid, text, public.app_role, text, integer)', 'execute'), 'authenticated can execute create_organization_invitation');

-- ─── T3. Table and column privileges ─────────────────────────────────────────
SELECT ok(NOT has_table_privilege('authenticated', 'public.organization_members', 'INSERT'), 'authenticated cannot insert memberships directly');
SELECT ok(NOT has_column_privilege('authenticated', 'public.organization_members', 'user_id', 'UPDATE'), 'authenticated cannot update organization_members.user_id');
SELECT ok(has_column_privilege('authenticated', 'public.organization_members', 'role', 'UPDATE'), 'authenticated can update organization_members.role (RLS decides)');
SELECT ok(has_column_privilege('authenticated', 'public.organization_members', 'status', 'UPDATE'), 'authenticated can update organization_members.status (RLS decides)');
SELECT ok(NOT has_table_privilege('authenticated', 'public.organization_invitations', 'INSERT'), 'authenticated cannot insert invitations directly');
SELECT ok(NOT has_column_privilege('authenticated', 'public.organization_invitations', 'token_hash', 'SELECT'), 'authenticated cannot read invitation token_hash');
SELECT ok(has_column_privilege('authenticated', 'public.organization_invitations', 'email', 'SELECT'), 'authenticated can read invitation email (RLS decides)');

-- ─── T4. Creating invitations ────────────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$SELECT public.create_organization_invitation('b0000000-0000-4000-8000-000000000001', 'Invitee@Inv.test', 'manager', encode(sha256('inv-b'::bytea), 'hex'), 168)$$,
  'admin creates an invitation'
);
SELECT throws_ok(
  $$SELECT public.create_organization_invitation('b0000000-0000-4000-8000-000000000001', 'invitee@inv.test', 'requestor', encode(sha256('inv-b-dup'::bytea), 'hex'), 168)$$,
  '23505', NULL, 'a second pending invitation for the same email is rejected'
);
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT public.create_organization_invitation('b0000000-0000-4000-8000-000000000001', 'someone@inv.test', 'admin', encode(sha256('inv-m'::bytea), 'hex'), 168)$$,
  '42501', 'forbidden_not_org_admin', 'a manager cannot create invitations'
);
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-00000000000e","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT public.create_organization_invitation('b0000000-0000-4000-8000-000000000001', 'someone@inv.test', 'admin', encode(sha256('inv-d'::bytea), 'hex'), 168)$$,
  '42501', 'forbidden_not_org_admin', 'an admin of another organization cannot invite into org1'
);
RESET ROLE;

-- ─── T5. Listing members ─────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*)::int FROM public.list_organization_members('b0000000-0000-4000-8000-000000000001')),
  2, 'admin lists the two members of org1'
);
SELECT is(
  (SELECT email FROM public.list_organization_members('b0000000-0000-4000-8000-000000000001') WHERE role = 'manager'),
  'manager@inv.test', 'the listing exposes the member email to the admin'
);
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT * FROM public.list_organization_members('b0000000-0000-4000-8000-000000000001')$$,
  '42501', 'forbidden_not_org_admin', 'a manager cannot list members with emails'
);
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-00000000000e","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT * FROM public.list_organization_members('b0000000-0000-4000-8000-000000000001')$$,
  '42501', 'forbidden_not_org_admin', 'an outsider cannot list org1 members'
);

-- ─── T6. Invitations are visible to org admins only, without token_hash ──────
SELECT is(
  (SELECT count(*)::int FROM public.organization_invitations WHERE organization_id = 'b0000000-0000-4000-8000-000000000001'),
  0, 'an outsider sees no org1 invitation'
);
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*)::int FROM public.organization_invitations WHERE organization_id = 'b0000000-0000-4000-8000-000000000001'),
  1, 'the org1 admin sees the pending invitation'
);
SELECT throws_ok(
  $$SELECT token_hash FROM public.organization_invitations$$,
  '42501', NULL, 'the admin cannot read token_hash'
);

-- ─── T7. An unconfirmed account cannot accept ────────────────────────────────
SELECT lives_ok(
  $$SELECT public.create_organization_invitation('b0000000-0000-4000-8000-000000000001', 'unconfirmed@inv.test', 'requestor', encode(sha256('inv-c'::bytea), 'hex'), 168)$$,
  'admin invites the unconfirmed address'
);
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT public.accept_organization_invitation(encode(sha256('inv-c'::bytea), 'hex'))$$,
  '42501', 'email_not_confirmed', 'an account with an unconfirmed email cannot accept'
);
RESET ROLE;

-- ─── T8. Another account cannot use someone else's invitation ────────────────
SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-00000000000e","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT public.accept_organization_invitation(encode(sha256('inv-b'::bytea), 'hex'))$$,
  '42501', 'invitation_email_mismatch', 'a different account cannot accept the invitation'
);
RESET ROLE;

-- ─── T9. The invitee accepts once ────────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$SELECT public.accept_organization_invitation(encode(sha256('inv-b'::bytea), 'hex'))$$,
  'the invitee accepts the invitation'
);
SELECT throws_ok(
  $$SELECT public.accept_organization_invitation(encode(sha256('inv-b'::bytea), 'hex'))$$,
  '23514', 'invitation_not_pending: current status is accepted', 'an accepted invitation cannot be reused'
);
RESET ROLE;

SELECT is(
  (SELECT role::text || '/' || status FROM public.organization_members
    WHERE organization_id = 'b0000000-0000-4000-8000-000000000001'
      AND user_id = 'a0000000-0000-4000-8000-00000000000c'),
  'manager/active', 'the invitee is an active member with the invited role'
);
SELECT is(
  (SELECT status FROM public.organization_invitations WHERE token_hash = encode(sha256('inv-b'::bytea), 'hex')),
  'accepted', 'the invitation is marked accepted'
);

-- ─── T10. Expired invitations are refused ────────────────────────────────────
INSERT INTO public.organization_invitations (organization_id, email, role, token_hash, status, invited_by, expires_at)
VALUES ('b0000000-0000-4000-8000-000000000001', 'expired@inv.test', 'requestor',
        encode(sha256('inv-e'::bytea), 'hex'), 'pending', 'a0000000-0000-4000-8000-00000000000a', now() - interval '1 hour');

SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-00000000000f","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT public.accept_organization_invitation(encode(sha256('inv-e'::bytea), 'hex'))$$,
  '23514', 'invitation_expired', 'an expired invitation is refused'
);
RESET ROLE;

-- ─── T11. Revoking invitations ───────────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$SELECT public.create_organization_invitation('b0000000-0000-4000-8000-000000000001', 'later@inv.test', 'requestor', encode(sha256('inv-l'::bytea), 'hex'), 168)$$,
  'admin creates an invitation to revoke'
);
RESET ROLE;
-- A manager cannot read invitations, so the id is captured beforehand.
SELECT set_config('test.later_invitation_id',
  (SELECT id::text FROM public.organization_invitations WHERE email = 'later@inv.test'), true);

SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT public.revoke_organization_invitation(current_setting('test.later_invitation_id')::uuid)$$,
  '42501', 'forbidden_not_org_admin', 'a manager cannot revoke an invitation'
);
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$SELECT public.revoke_organization_invitation((SELECT id FROM public.organization_invitations WHERE email = 'later@inv.test'))$$,
  'the admin revokes the invitation'
);
SELECT is(
  (SELECT status FROM public.organization_invitations WHERE email = 'later@inv.test'),
  'revoked', 'the invitation is marked revoked'
);
SELECT throws_ok(
  $$SELECT public.revoke_organization_invitation((SELECT id FROM public.organization_invitations WHERE email = 'later@inv.test'))$$,
  '23514', 'invitation_not_pending: current status is revoked', 'a revoked invitation cannot be revoked again'
);

-- ─── T12. Member updates: role and status only, last admin protected ─────────
SELECT throws_ok(
  $$UPDATE public.organization_members SET user_id = 'a0000000-0000-4000-8000-00000000000e'
    WHERE id = 'c0000000-0000-4000-8000-00000000000b'$$,
  '42501', NULL, 'an admin cannot reassign a membership to another user'
);
SELECT lives_ok(
  $$UPDATE public.organization_members SET role = 'requestor' WHERE id = 'c0000000-0000-4000-8000-00000000000b'$$,
  'an admin changes a member role'
);
RESET ROLE;
SELECT is(
  (SELECT role::text FROM public.organization_members WHERE id = 'c0000000-0000-4000-8000-00000000000b'),
  'requestor', 'the role change is persisted'
);

SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$UPDATE public.organization_members SET role = 'requestor' WHERE id = 'c0000000-0000-4000-8000-00000000000a'$$,
  'a requestor update of the admin row runs but matches no row'
);
RESET ROLE;
SELECT is(
  (SELECT role::text FROM public.organization_members WHERE id = 'c0000000-0000-4000-8000-00000000000a'),
  'admin', 'a non-admin cannot demote the admin'
);

SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$UPDATE public.organization_members SET role = 'manager' WHERE id = 'c0000000-0000-4000-8000-00000000000a'$$,
  '23514', NULL, 'the last active admin cannot demote themself'
);
SELECT lives_ok(
  $$UPDATE public.organization_members SET status = 'inactive' WHERE id = 'c0000000-0000-4000-8000-00000000000b'$$,
  'an admin deactivates a member'
);
RESET ROLE;
SELECT ok(
  NOT public.is_org_member('a0000000-0000-4000-8000-00000000000b', 'b0000000-0000-4000-8000-000000000001'),
  'a deactivated member is no longer an organization member'
);

-- ─── T13. No direct membership insert ────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$INSERT INTO public.organization_members (organization_id, user_id, role, status)
    VALUES ('b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-00000000000e', 'admin', 'active')$$,
  '42501', NULL, 'an admin cannot add a user without an invitation'
);

-- ─── T14. No cross-organization access ───────────────────────────────────────
SELECT is(
  (SELECT count(*)::int FROM public.organization_members WHERE organization_id = 'b0000000-0000-4000-8000-000000000002'),
  0, 'the org1 admin sees no org2 membership'
);
SELECT throws_ok(
  $$SELECT * FROM public.list_organization_members('b0000000-0000-4000-8000-000000000002')$$,
  '42501', 'forbidden_not_org_admin', 'the org1 admin cannot list org2 members'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
