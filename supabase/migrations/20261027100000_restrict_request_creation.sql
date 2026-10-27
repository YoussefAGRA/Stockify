-- ============================================================================
-- Migration: 20261027100000_restrict_request_creation.sql
-- Purpose:   Fix AUD01-001: a requestor could create an already-reviewed request.
--
-- Root cause: the INSERT policy on inventory_requests only checked membership
-- and requested_by = auth.uid(). status, reviewed_by and reviewed_at were taken
-- from the client as sent; their defaults ('pending', NULL) only apply when the
-- column is omitted. A requestor could therefore insert status = 'approved' or
-- 'fulfilled', or a forged reviewed_by / reviewed_at (even a user of another
-- organization), skipping the review that only admins and managers may do
-- (UPDATE policy).
--
-- Fix: the same INSERT policy, with one more condition. Members who are not
-- admin or manager of the organization may only insert status = 'pending' with
-- reviewed_by and reviewed_at NULL; anything else fails the WITH CHECK (42501).
-- Admins and managers keep the previous behaviour unchanged. Explicit NULL for
-- status is already refused by NOT NULL. No privilege, other policy or existing
-- row is changed.
--
-- Rollback:
--   DROP POLICY "Org members can insert own requests" ON public.inventory_requests;
--   CREATE POLICY "Org members can insert own requests"
--     ON public.inventory_requests FOR INSERT TO authenticated
--     WITH CHECK (public.is_org_member(auth.uid(), organization_id) AND requested_by = auth.uid());
-- ============================================================================

DROP POLICY IF EXISTS "Org members can insert own requests" ON public.inventory_requests;

CREATE POLICY "Org members can insert own requests"
  ON public.inventory_requests FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_org_member(auth.uid(), organization_id)
    AND requested_by = auth.uid()
    AND (
      (status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL)
      OR public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
    )
  );
