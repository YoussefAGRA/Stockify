-- ============================================================================
-- Migration: 20261027110000_protect_audit_columns.sql
-- Purpose:   Fix AUD01-005: audit columns could be forged by admins and managers.
--
-- Root cause: the UPDATE policies of inventory_requests, purchase_orders and
-- organizations only check the caller's role in the organization. Nothing
-- constrained the audit columns: requested_by, reviewed_by, reviewed_at and
-- created_by took any value sent by the client, including a user of another
-- organization (the foreign keys only point to auth.users), and a manager could
-- insert or approve their own request.
--
-- Invariants (confirmed business decisions D-B1..D-B5, D-C1, D-C2), enforced by
-- BEFORE triggers for the API roles (authenticated, anon). Authorization by
-- role and organization stays with the existing RLS policies: only admins and
-- managers of the row's organization can update a request or a purchase order,
-- and only admins can update an organization. Server-side code (SECURITY
-- DEFINER functions, FK actions, service_role) runs as another role and is not
-- affected, like trg_items_quantity_via_movement.
--
--   inventory_requests
--     · a review is a transition of status into 'approved' or 'declined'; the
--       database records reviewed_by = auth.uid() and reviewed_at = now(). A
--       different reviewed_by is refused; a client reviewed_at is replaced;
--     · the requester cannot review their own request (compared with the stored
--       requested_by, not with a client value);
--     · outside a review, reviewed_by and reviewed_at never change: the approval
--       stays traceable through partially_fulfilled and fulfilled;
--     · a request cannot be created already reviewed (status approved/declined
--       or review fields set): it would be a self-review;
--     · requested_by is immutable.
--   purchase_orders
--     · created_by is set from auth.uid() at insert (a different value is
--       refused); it is immutable afterwards. Historical rows without author
--       keep NULL; the column stays nullable.
--   organizations
--     · created_by is immutable; organizations are created by
--       create_organization_with_admin, which records the caller.
--
-- Errors use SQLSTATE 42501, like the existing guards. No privilege, policy,
-- constraint or existing row is changed.
--
-- Rollback:
--   DROP TRIGGER trg_inventory_requests_review_integrity ON public.inventory_requests;
--   DROP TRIGGER trg_purchase_orders_created_by_integrity ON public.purchase_orders;
--   DROP TRIGGER trg_organizations_created_by_immutable ON public.organizations;
--   DROP FUNCTION public.enforce_request_review_integrity();
--   DROP FUNCTION public.enforce_purchase_order_author();
--   DROP FUNCTION public.prevent_organization_creator_change();
-- ============================================================================

-- ─── 1. inventory_requests: requester and review ────────────────────────────
CREATE OR REPLACE FUNCTION public.enforce_request_review_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status IN ('approved', 'declined')
       OR NEW.reviewed_by IS NOT NULL
       OR NEW.reviewed_at IS NOT NULL THEN
      RAISE EXCEPTION 'request_created_reviewed: a request is reviewed after creation, by another member'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.requested_by IS DISTINCT FROM OLD.requested_by THEN
    RAISE EXCEPTION 'requested_by_immutable: the requester of a request cannot change'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.status IN ('approved', 'declined') AND NEW.status IS DISTINCT FROM OLD.status THEN
    IF v_user_id IS NULL OR v_user_id = OLD.requested_by THEN
      RAISE EXCEPTION 'self_review_forbidden: a request is reviewed by another admin or manager'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.reviewed_by IS NOT NULL AND NEW.reviewed_by <> v_user_id THEN
      RAISE EXCEPTION 'reviewer_must_be_caller: reviewed_by is the authenticated reviewer'
        USING ERRCODE = '42501';
    END IF;
    NEW.reviewed_by := v_user_id;
    NEW.reviewed_at := now();
  ELSIF NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
     OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at THEN
    RAISE EXCEPTION 'review_fields_immutable: reviewed_by and reviewed_at change only with a review decision'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_request_review_integrity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_inventory_requests_review_integrity ON public.inventory_requests;
CREATE TRIGGER trg_inventory_requests_review_integrity
  BEFORE INSERT OR UPDATE ON public.inventory_requests
  FOR EACH ROW EXECUTE FUNCTION public.enforce_request_review_integrity();

-- ─── 2. purchase_orders: author set by the database ─────────────────────────
CREATE OR REPLACE FUNCTION public.enforce_purchase_order_author()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.created_by IS NOT NULL AND NEW.created_by IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'created_by_must_be_caller: the author of a purchase order is the authenticated user'
        USING ERRCODE = '42501';
    END IF;
    NEW.created_by := auth.uid();
  ELSIF NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'created_by_immutable: the author of a purchase order cannot change'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_purchase_order_author() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_purchase_orders_created_by_integrity ON public.purchase_orders;
CREATE TRIGGER trg_purchase_orders_created_by_integrity
  BEFORE INSERT OR UPDATE ON public.purchase_orders
  FOR EACH ROW EXECUTE FUNCTION public.enforce_purchase_order_author();

-- ─── 3. organizations: creator immutable ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.prevent_organization_creator_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.created_by IS DISTINCT FROM OLD.created_by
     AND current_user IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'created_by_immutable: the creator of an organization cannot change'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_organization_creator_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_organizations_created_by_immutable ON public.organizations;
CREATE TRIGGER trg_organizations_created_by_immutable
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.prevent_organization_creator_change();
