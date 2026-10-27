-- pgTAP AUD01-005: integrity of audit columns (who created / requested /
-- reviewed a row).
--
-- Two kinds of assertions:
--   C  invariants that must always hold, including legitimate workflows;
--   V  forgeries refused under the confirmed business rules (they failed
--      before 20261027110000_protect_audit_columns).
-- Business rules (decisions D-B1..D-B5, D-C1, D-C2):
--   · a review (transition to 'approved' or 'declined') is done by an admin or
--     manager of the organization, never by the requester; the database records
--     reviewed_by = auth.uid() and reviewed_at = now();
--   · outside such a transition reviewed_by / reviewed_at never change, so the
--     approval stays traceable through partially_fulfilled / fulfilled;
--   · requested_by, purchase_orders.created_by (set from auth.uid() at insert)
--     and organizations.created_by are immutable.
-- Run locally with: npx supabase test db
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(61);

-- ─── Fixtures (as postgres) ──────────────────────────────────────────────────
-- Org A: admin a1, manager a2, requestor a3, manager a4 · Org B: admin b1, manager b2
INSERT INTO auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
VALUES
  ('8a000000-0000-4000-8000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-admin@audit.test', now(), '{"full_name":"A Admin"}', now(), now()),
  ('8a000000-0000-4000-8000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-manager@audit.test', now(), '{"full_name":"A Manager"}', now(), now()),
  ('8a000000-0000-4000-8000-0000000000a3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-requestor@audit.test', now(), '{"full_name":"A Requestor"}', now(), now()),
  ('8a000000-0000-4000-8000-0000000000a4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-manager2@audit.test', now(), '{"full_name":"A Manager 2"}', now(), now()),
  ('8a000000-0000-4000-8000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b-admin@audit.test', now(), '{"full_name":"B Admin"}', now(), now()),
  ('8a000000-0000-4000-8000-0000000000b2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b-manager@audit.test', now(), '{"full_name":"B Manager"}', now(), now());

INSERT INTO public.organizations (id, name, slug, created_by) VALUES
  ('8b000000-0000-4000-8000-00000000000a', 'Audit Org A', 'audit-org-a', '8a000000-0000-4000-8000-0000000000a1'),
  ('8b000000-0000-4000-8000-00000000000b', 'Audit Org B', 'audit-org-b', '8a000000-0000-4000-8000-0000000000b1');

INSERT INTO public.organization_members (organization_id, user_id, role, status) VALUES
  ('8b000000-0000-4000-8000-00000000000a', '8a000000-0000-4000-8000-0000000000a1', 'admin', 'active'),
  ('8b000000-0000-4000-8000-00000000000a', '8a000000-0000-4000-8000-0000000000a2', 'manager', 'active'),
  ('8b000000-0000-4000-8000-00000000000a', '8a000000-0000-4000-8000-0000000000a3', 'requestor', 'active'),
  ('8b000000-0000-4000-8000-00000000000a', '8a000000-0000-4000-8000-0000000000a4', 'manager', 'active'),
  ('8b000000-0000-4000-8000-00000000000b', '8a000000-0000-4000-8000-0000000000b1', 'admin', 'active'),
  ('8b000000-0000-4000-8000-00000000000b', '8a000000-0000-4000-8000-0000000000b2', 'manager', 'active');

INSERT INTO public.suppliers (id, organization_id, name) VALUES
  ('8c000000-0000-4000-8000-0000000000a1', '8b000000-0000-4000-8000-00000000000a', 'Audit Supplier A');
INSERT INTO public.items (id, organization_id, name, sku) VALUES
  ('8d000000-0000-4000-8000-0000000000a1', '8b000000-0000-4000-8000-00000000000a', 'Audit Item A', 'AUD-A');

-- One purchase order and one pending request per mutating assertion, so that a
-- change accepted today never leaks into the next assertion.
INSERT INTO public.purchase_orders (id, organization_id, supplier_id, created_by)
SELECT ('8e000000-0000-4000-8000-0000000000' || n)::uuid, '8b000000-0000-4000-8000-00000000000a',
       '8c000000-0000-4000-8000-0000000000a1', '8a000000-0000-4000-8000-0000000000a2'
FROM unnest(ARRAY['01','02','03']) AS n;
INSERT INTO public.inventory_requests (id, organization_id, requested_by)
SELECT ('8f000000-0000-4000-8000-0000000000' || n)::uuid, '8b000000-0000-4000-8000-00000000000a',
       '8a000000-0000-4000-8000-0000000000a3'
FROM unnest(ARRAY['01','02','03','04','05','06','07','08','09','10','11','14','18','19','21']) AS n;
-- 12, 13: requested by manager a2 (self-review) · 15, 16, 17, 20: already
-- approved by a4 at a fixed past time (logistics transitions)
INSERT INTO public.inventory_requests (id, organization_id, requested_by) VALUES
  ('8f000000-0000-4000-8000-000000000012', '8b000000-0000-4000-8000-00000000000a', '8a000000-0000-4000-8000-0000000000a2'),
  ('8f000000-0000-4000-8000-000000000013', '8b000000-0000-4000-8000-00000000000a', '8a000000-0000-4000-8000-0000000000a2');
INSERT INTO public.inventory_requests (id, organization_id, requested_by, status, reviewed_by, reviewed_at)
SELECT ('8f000000-0000-4000-8000-0000000000' || n)::uuid, '8b000000-0000-4000-8000-00000000000a',
       '8a000000-0000-4000-8000-0000000000a3', 'approved', '8a000000-0000-4000-8000-0000000000a4', '2026-01-02 10:00:00+00'
FROM unnest(ARRAY['15','16','17','20']) AS n;
-- 04, 05: historical purchase orders without author
INSERT INTO public.purchase_orders (id, organization_id, supplier_id) VALUES
  ('8e000000-0000-4000-8000-000000000004', '8b000000-0000-4000-8000-00000000000a', '8c000000-0000-4000-8000-0000000000a1'),
  ('8e000000-0000-4000-8000-000000000005', '8b000000-0000-4000-8000-00000000000a', '8c000000-0000-4000-8000-0000000000a1');

-- ─── A. Request creation (requestor of A) ───────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"8a000000-0000-4000-8000-0000000000a3","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by) VALUES ('8b000000-0000-4000-8000-00000000000a', '8a000000-0000-4000-8000-0000000000a3')$$,
  'C-A1 requestor: creates own pending request'
);
SELECT throws_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by) VALUES ('8b000000-0000-4000-8000-00000000000a', '8a000000-0000-4000-8000-0000000000a2')$$,
  '42501', NULL, 'C-A2 requestor: requested_by = another A member refused (RLS)'
);
SELECT throws_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by) VALUES ('8b000000-0000-4000-8000-00000000000a', '8a000000-0000-4000-8000-0000000000b1')$$,
  '42501', NULL, 'C-A3 requestor: requested_by = a B user refused (RLS)'
);
SELECT throws_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by, status, reviewed_by, reviewed_at)
    VALUES ('8b000000-0000-4000-8000-00000000000a', '8a000000-0000-4000-8000-0000000000a3', 'approved', '8a000000-0000-4000-8000-0000000000a2', now())$$,
  '42501', NULL, 'C-A4 requestor: pre-reviewed request refused (AUD01-001 fix still active)'
);
SELECT throws_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by, reviewed_by)
    VALUES ('8b000000-0000-4000-8000-00000000000a', '8a000000-0000-4000-8000-0000000000a3', '8a000000-0000-4000-8000-0000000000b1')$$,
  '42501', NULL, 'C-A5 requestor: reviewed_by = a B user refused (AUD01-001 fix still active)'
);

-- ─── B. Request review ───────────────────────────────────────────────────────
WITH u AS (UPDATE public.inventory_requests SET status = 'approved', reviewed_by = '8a000000-0000-4000-8000-0000000000a3', reviewed_at = now()
           WHERE id = '8f000000-0000-4000-8000-000000000001' RETURNING 1)
SELECT is(count(*)::int, 0, 'C-B1 requestor: cannot review own request, zero rows updated (RLS)') FROM u;
WITH u AS (UPDATE public.inventory_requests SET requested_by = '8a000000-0000-4000-8000-0000000000a2'
           WHERE id = '8f000000-0000-4000-8000-000000000002' RETURNING 1)
SELECT is(count(*)::int, 0, 'C-B2 requestor: cannot re-attribute own request, zero rows updated (RLS)') FROM u;
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"8a000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
WITH u AS (UPDATE public.inventory_requests SET status = 'approved', reviewed_by = '8a000000-0000-4000-8000-0000000000b2', reviewed_at = now()
           WHERE id = '8f000000-0000-4000-8000-000000000003' RETURNING 1)
SELECT is(count(*)::int, 0, 'C-B3 B manager: cannot review an A request, zero rows updated (RLS)') FROM u;
RESET ROLE;

SET LOCAL ROLE anon;
WITH u AS (UPDATE public.inventory_requests SET reviewed_by = NULL WHERE organization_id = '8b000000-0000-4000-8000-00000000000a' RETURNING 1)
SELECT is(count(*)::int, 0, 'C-B4 anon: zero rows updated (RLS, no anon policy)') FROM u;
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"8a000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
WITH u AS (UPDATE public.inventory_requests SET status = 'approved', reviewed_by = '8a000000-0000-4000-8000-0000000000a2', reviewed_at = now()
           WHERE id = '8f000000-0000-4000-8000-000000000004' RETURNING 1)
SELECT is(count(*)::int, 1, 'C-B5 A manager: legitimate review (approved, reviewed_by = self, reviewed_at = now)') FROM u;

-- V: identity forgery on requests
SELECT throws_ok(
  $$UPDATE public.inventory_requests SET requested_by = '8a000000-0000-4000-8000-0000000000a4' WHERE id = '8f000000-0000-4000-8000-000000000005'$$,
  '42501', NULL, 'V-B1 A manager: cannot re-attribute a request to another member (requested_by)'
);
SELECT throws_ok(
  $$UPDATE public.inventory_requests SET requested_by = '8a000000-0000-4000-8000-0000000000b1' WHERE id = '8f000000-0000-4000-8000-000000000006'$$,
  '42501', NULL, 'V-B2 A manager: cannot attribute a request to a user of another organization (requested_by)'
);
SELECT throws_ok(
  $$UPDATE public.inventory_requests SET status = 'approved', reviewed_by = '8a000000-0000-4000-8000-0000000000b1', reviewed_at = now()
    WHERE id = '8f000000-0000-4000-8000-000000000007'$$,
  '42501', NULL, 'V-B3 A manager: cannot record a user of another organization as reviewer (reviewed_by)'
);
SELECT throws_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by, status, reviewed_by, reviewed_at)
    VALUES ('8b000000-0000-4000-8000-00000000000a', '8a000000-0000-4000-8000-0000000000a2', 'approved', '8a000000-0000-4000-8000-0000000000b1', now())$$,
  '42501', NULL, 'V-B4 A manager: cannot insert a request reviewed by a user of another organization'
);

-- D-B1: the reviewer is the authenticated user
SELECT throws_ok(
  $$UPDATE public.inventory_requests SET status = 'approved', reviewed_by = '8a000000-0000-4000-8000-0000000000a4', reviewed_at = now()
    WHERE id = '8f000000-0000-4000-8000-000000000008'$$,
  '42501', NULL, 'V-B5 A manager: cannot record another A manager as reviewer (trigger)'
);
SELECT throws_ok(
  $$UPDATE public.inventory_requests SET status = 'declined', reviewed_by = '8a000000-0000-4000-8000-0000000000a3', reviewed_at = now()
    WHERE id = '8f000000-0000-4000-8000-000000000011'$$,
  '42501', NULL, 'V-B6 A manager: cannot record a requestor as reviewer (trigger)'
);
-- D-B2 / D-B3: a decision always carries a reviewer and a server timestamp
WITH u AS (UPDATE public.inventory_requests SET status = 'approved'
           WHERE id = '8f000000-0000-4000-8000-000000000009' RETURNING reviewed_by::text || '/' || (reviewed_at = now())::text AS r)
SELECT is((SELECT r FROM u), '8a000000-0000-4000-8000-0000000000a2/true', 'V-B7 approve without review fields: reviewed_by = caller, reviewed_at = now() set by the database') FROM (SELECT 1) s;
WITH u AS (UPDATE public.inventory_requests SET status = 'approved', reviewed_at = now() - interval '10 days'
           WHERE id = '8f000000-0000-4000-8000-000000000014' RETURNING reviewed_at = now() AS r)
SELECT is((SELECT r FROM u), true, 'V-B8 backdated reviewed_at on approval replaced by the database time') FROM (SELECT 1) s;
SELECT throws_ok(
  $$UPDATE public.inventory_requests SET reviewed_by = '8a000000-0000-4000-8000-0000000000a2', reviewed_at = now() + interval '30 days'
    WHERE id = '8f000000-0000-4000-8000-000000000010'$$,
  '42501', NULL, 'V-B9 A manager: review fields cannot be set on a pending request without a decision (trigger)'
);
-- D-B5: no self-review
SELECT throws_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by, status, reviewed_by, reviewed_at)
    VALUES ('8b000000-0000-4000-8000-00000000000a', '8a000000-0000-4000-8000-0000000000a2', 'approved', '8a000000-0000-4000-8000-0000000000a2', now())$$,
  '42501', NULL, 'V-B10 A manager: cannot insert a self-approved request (trigger)'
);
SELECT throws_ok(
  $$UPDATE public.inventory_requests SET status = 'approved' WHERE id = '8f000000-0000-4000-8000-000000000012'$$,
  '42501', NULL, 'V-B11 A manager: cannot approve own request (trigger)'
);
SELECT throws_ok(
  $$UPDATE public.inventory_requests SET status = 'declined' WHERE id = '8f000000-0000-4000-8000-000000000012'$$,
  '42501', NULL, 'V-B12 A manager: cannot decline own request (trigger)'
);
-- D-B2: logistics transitions keep the original review
WITH u AS (UPDATE public.inventory_requests SET status = 'partially_fulfilled'
           WHERE id = '8f000000-0000-4000-8000-000000000015' RETURNING reviewed_by::text || '/' || reviewed_at::text AS r)
SELECT is((SELECT r FROM u), '8a000000-0000-4000-8000-0000000000a4/2026-01-02 10:00:00+00', 'C-B8 approved -> partially_fulfilled keeps reviewer and review time') FROM (SELECT 1) s;
WITH u AS (UPDATE public.inventory_requests SET status = 'fulfilled'
           WHERE id = '8f000000-0000-4000-8000-000000000015' RETURNING reviewed_by::text || '/' || reviewed_at::text AS r)
SELECT is((SELECT r FROM u), '8a000000-0000-4000-8000-0000000000a4/2026-01-02 10:00:00+00', 'C-B9 partially_fulfilled -> fulfilled keeps reviewer and review time') FROM (SELECT 1) s;
SELECT throws_ok(
  $$UPDATE public.inventory_requests SET status = 'partially_fulfilled', reviewed_by = '8a000000-0000-4000-8000-0000000000a2'
    WHERE id = '8f000000-0000-4000-8000-000000000016'$$,
  '42501', NULL, 'V-B13 A manager: cannot rewrite the reviewer during fulfilment (trigger)'
);
SELECT throws_ok(
  $$UPDATE public.inventory_requests SET reviewed_at = now() WHERE id = '8f000000-0000-4000-8000-000000000017'$$,
  '42501', NULL, 'V-B14 A manager: cannot change the review time of an approved request (trigger)'
);
WITH u AS (UPDATE public.inventory_requests SET reason = 'clarified'
           WHERE id = '8f000000-0000-4000-8000-000000000020' RETURNING status || '/' || reviewed_by::text || '/' || reviewed_at::text AS r)
SELECT is((SELECT r FROM u), 'approved/8a000000-0000-4000-8000-0000000000a4/2026-01-02 10:00:00+00', 'C-B10 editing an approved request keeps its review') FROM (SELECT 1) s;
-- pending -> cancelled is not a review decision
WITH u AS (UPDATE public.inventory_requests SET status = 'cancelled'
           WHERE id = '8f000000-0000-4000-8000-000000000018' RETURNING status || '/' || coalesce(reviewed_by::text, '-') || '/' || coalesce(reviewed_at::text, '-') AS r)
SELECT is((SELECT r FROM u), 'cancelled/-/-', 'C-B11 A manager: pending -> cancelled allowed without review fields') FROM (SELECT 1) s;
RESET ROLE;

-- Reviews by another authorized member
SELECT set_config('request.jwt.claims', '{"sub":"8a000000-0000-4000-8000-0000000000a4","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
WITH u AS (UPDATE public.inventory_requests SET status = 'approved'
           WHERE id = '8f000000-0000-4000-8000-000000000013' RETURNING reviewed_by::text || '/' || (reviewed_at = now())::text AS r)
SELECT is((SELECT r FROM u), '8a000000-0000-4000-8000-0000000000a4/true', 'C-B12 another A manager approves a manager request') FROM (SELECT 1) s;
WITH u AS (UPDATE public.inventory_requests SET status = 'declined'
           WHERE id = '8f000000-0000-4000-8000-000000000021' RETURNING reviewed_by::text || '/' || (reviewed_at = now())::text AS r)
SELECT is((SELECT r FROM u), '8a000000-0000-4000-8000-0000000000a4/true', 'C-B13 A manager declines a requestor request') FROM (SELECT 1) s;
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"8a000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
WITH u AS (UPDATE public.inventory_requests SET status = 'approved'
           WHERE id = '8f000000-0000-4000-8000-000000000019' RETURNING reviewed_by::text || '/' || (reviewed_at = now())::text AS r)
SELECT is((SELECT r FROM u), '8a000000-0000-4000-8000-0000000000a1/true', 'C-B14 A admin approves a requestor request') FROM (SELECT 1) s;
RESET ROLE;

SELECT is(
  (SELECT status || '/' || reviewed_by::text FROM public.inventory_requests WHERE id = '8f000000-0000-4000-8000-000000000004'),
  'approved/8a000000-0000-4000-8000-0000000000a2', 'C-B6 legitimate review persisted'
);
SELECT is(
  (SELECT status || '/' || coalesce(reviewed_by::text, '-') || '/' || requested_by::text FROM public.inventory_requests WHERE id = '8f000000-0000-4000-8000-000000000001'),
  'pending/-/8a000000-0000-4000-8000-0000000000a3', 'C-B7 refused requestor review left the row unchanged'
);

-- ─── C. Purchase orders and organizations ───────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"8a000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$INSERT INTO public.purchase_orders (organization_id, supplier_id, created_by)
    VALUES ('8b000000-0000-4000-8000-00000000000a', '8c000000-0000-4000-8000-0000000000a1', '8a000000-0000-4000-8000-0000000000a2')$$,
  'C-C1 A manager: purchase order with created_by = self'
);
SELECT throws_ok(
  $$INSERT INTO public.purchase_orders (organization_id, supplier_id, created_by)
    VALUES ('8b000000-0000-4000-8000-00000000000a', '8c000000-0000-4000-8000-0000000000a1', '8a000000-0000-4000-8000-0000000000a4')$$,
  '42501', NULL, 'C-C2 A manager: created_by = another A member refused at insert (RLS)'
);
SELECT throws_ok(
  $$INSERT INTO public.purchase_orders (organization_id, supplier_id, created_by)
    VALUES ('8b000000-0000-4000-8000-00000000000a', '8c000000-0000-4000-8000-0000000000a1', '8a000000-0000-4000-8000-0000000000b1')$$,
  '42501', NULL, 'C-C3 A manager: created_by = a B user refused at insert (RLS)'
);
-- D-C1: the author is set by the database from auth.uid()
WITH i AS (INSERT INTO public.purchase_orders (organization_id, supplier_id)
           VALUES ('8b000000-0000-4000-8000-00000000000a', '8c000000-0000-4000-8000-0000000000a1') RETURNING created_by::text AS r)
SELECT is((SELECT r FROM i), '8a000000-0000-4000-8000-0000000000a2', 'V-C4 purchase order without created_by: author = caller, set by the database') FROM (SELECT 1) s;
WITH i AS (INSERT INTO public.purchase_orders (organization_id, supplier_id, created_by)
           VALUES ('8b000000-0000-4000-8000-00000000000a', '8c000000-0000-4000-8000-0000000000a1', NULL) RETURNING created_by::text AS r)
SELECT is((SELECT r FROM i), '8a000000-0000-4000-8000-0000000000a2', 'V-C5 purchase order with explicit NULL created_by: author = caller') FROM (SELECT 1) s;
WITH u AS (UPDATE public.purchase_orders SET notes = 'edited' WHERE id = '8e000000-0000-4000-8000-000000000004' RETURNING coalesce(created_by::text, '-') AS r)
SELECT is((SELECT r FROM u), '-', 'C-C9 historical purchase order without author stays editable and keeps NULL') FROM (SELECT 1) s;
SELECT throws_ok(
  $$UPDATE public.purchase_orders SET created_by = '8a000000-0000-4000-8000-0000000000a2' WHERE id = '8e000000-0000-4000-8000-000000000005'$$,
  '42501', NULL, 'V-C6 A manager: cannot claim authorship of a historical purchase order (trigger)'
);
-- V: author rewrite after creation
SELECT throws_ok(
  $$UPDATE public.purchase_orders SET created_by = '8a000000-0000-4000-8000-0000000000b1' WHERE id = '8e000000-0000-4000-8000-000000000002'$$,
  '42501', NULL, 'V-C1 A manager: cannot attribute a purchase order to a user of another organization (created_by)'
);
SELECT throws_ok(
  $$UPDATE public.purchase_orders SET created_by = '8a000000-0000-4000-8000-0000000000a4' WHERE id = '8e000000-0000-4000-8000-000000000003'$$,
  '42501', NULL, 'V-C2 A manager: cannot rewrite the author of a purchase order (created_by)'
);
WITH u AS (UPDATE public.organizations SET created_by = '8a000000-0000-4000-8000-0000000000a2' WHERE id = '8b000000-0000-4000-8000-00000000000a' RETURNING 1)
SELECT is(count(*)::int, 0, 'C-C4 A manager: organization not updatable, zero rows (admins only, RLS)') FROM u;
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"8a000000-0000-4000-8000-0000000000a3","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
WITH u AS (UPDATE public.purchase_orders SET created_by = '8a000000-0000-4000-8000-0000000000a3' WHERE id = '8e000000-0000-4000-8000-000000000001' RETURNING 1)
SELECT is(count(*)::int, 0, 'C-C5 requestor: purchase order author not updatable, zero rows (RLS)') FROM u;
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"8a000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
WITH u AS (UPDATE public.organizations SET created_by = '8a000000-0000-4000-8000-0000000000b1' WHERE id = '8b000000-0000-4000-8000-00000000000a' RETURNING 1)
SELECT is(count(*)::int, 0, 'C-C6 B admin: organization A author not updatable, zero rows (RLS)') FROM u;
SELECT throws_ok(
  $$INSERT INTO public.organizations (name, slug, created_by) VALUES ('Forged', 'audit-forged', '8a000000-0000-4000-8000-0000000000a1')$$,
  '42501', NULL, 'C-C7 authenticated: direct organization insert refused (privilege, RPC only)'
);
SELECT is(
  (SELECT created_by::text FROM public.create_organization_with_admin('Audit Org C', 'audit-org-c')),
  '8a000000-0000-4000-8000-0000000000b1', 'C-C8 create_organization_with_admin: created_by = caller'
);
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"8a000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$UPDATE public.organizations SET created_by = '8a000000-0000-4000-8000-0000000000b1' WHERE id = '8b000000-0000-4000-8000-00000000000a'$$,
  '42501', NULL, 'V-C3 A admin: cannot record a user of another organization as creator (organizations.created_by)'
);
-- D-C2: the creator is immutable; admin changes go through memberships
SELECT throws_ok(
  $$UPDATE public.organizations SET created_by = '8a000000-0000-4000-8000-0000000000a2' WHERE id = '8b000000-0000-4000-8000-00000000000a'$$,
  '42501', NULL, 'V-C7 A admin: cannot rewrite organizations.created_by to another member (trigger)'
);
WITH u AS (UPDATE public.organizations SET name = 'Audit Org A renamed' WHERE id = '8b000000-0000-4000-8000-00000000000a' RETURNING created_by::text AS r)
SELECT is((SELECT r FROM u), '8a000000-0000-4000-8000-0000000000a1', 'C-C10 A admin: renaming the organization keeps its creator') FROM (SELECT 1) s;
WITH u AS (UPDATE public.organization_members SET role = 'admin'
           WHERE organization_id = '8b000000-0000-4000-8000-00000000000a' AND user_id = '8a000000-0000-4000-8000-0000000000a4' RETURNING 1)
SELECT is(count(*)::int, 1, 'C-C11 A admin: promoting a member to admin still works (membership roles)') FROM u;

-- ─── D. Audit columns written only by the server ─────────────────────────────
SELECT throws_ok(
  $$UPDATE public.organization_members SET invited_by = '8a000000-0000-4000-8000-0000000000b1' WHERE organization_id = '8b000000-0000-4000-8000-00000000000a'$$,
  '42501', NULL, 'C-D1 admin: organization_members.invited_by not updatable (column privilege)'
);
SELECT throws_ok(
  $$UPDATE public.organization_invitations SET invited_by = '8a000000-0000-4000-8000-0000000000b1' WHERE organization_id = '8b000000-0000-4000-8000-00000000000a'$$,
  '42501', NULL, 'C-D2 admin: organization_invitations.invited_by not updatable (privilege)'
);
SELECT throws_ok(
  $$UPDATE public.organization_invitations SET accepted_by = '8a000000-0000-4000-8000-0000000000a1', accepted_at = now() WHERE organization_id = '8b000000-0000-4000-8000-00000000000a'$$,
  '42501', NULL, 'C-D3 admin: organization_invitations.accepted_by / accepted_at not updatable (privilege)'
);
SELECT throws_ok(
  $$UPDATE public.stock_movements SET performed_by = '8a000000-0000-4000-8000-0000000000b1' WHERE organization_id = '8b000000-0000-4000-8000-00000000000a'$$,
  '42501', NULL, 'C-D4 admin: stock_movements.performed_by not updatable (privilege)'
);
SELECT throws_ok(
  $$INSERT INTO public.stock_movements (organization_id, item_id, quantity, direction, movement_type, resulting_quantity, performed_by)
    VALUES ('8b000000-0000-4000-8000-00000000000a', '8d000000-0000-4000-8000-0000000000a1', 1, 'in', 'received', 1, '8a000000-0000-4000-8000-0000000000b1')$$,
  '42501', NULL, 'C-D5 admin: stock movement with a forged performed_by refused (privilege, RPC only)'
);
SELECT is(
  (SELECT performed_by::text FROM public.record_stock_movement('8b000000-0000-4000-8000-00000000000a', '8d000000-0000-4000-8000-0000000000a1', 'received', 2)),
  '8a000000-0000-4000-8000-0000000000a1', 'C-D6 record_stock_movement: performed_by = caller'
);
RESET ROLE;

-- ─── E. Cross-check as postgres: nothing forged reached a row ───────────────
SELECT is(
  (SELECT count(*)::int FROM public.inventory_requests
   WHERE organization_id = '8b000000-0000-4000-8000-00000000000a'
     AND (requested_by IN ('8a000000-0000-4000-8000-0000000000b1', '8a000000-0000-4000-8000-0000000000b2')
          OR reviewed_by IN ('8a000000-0000-4000-8000-0000000000b1', '8a000000-0000-4000-8000-0000000000b2'))),
  0, 'V-E1 no A request references a B user as author or reviewer'
);
SELECT is(
  (SELECT count(*)::int FROM public.purchase_orders
   WHERE organization_id = '8b000000-0000-4000-8000-00000000000a'
     AND created_by IN ('8a000000-0000-4000-8000-0000000000b1', '8a000000-0000-4000-8000-0000000000b2')),
  0, 'V-E2 no A purchase order is attributed to a B user'
);
SELECT is(
  (SELECT count(*)::int FROM public.stock_movements
   WHERE organization_id = '8b000000-0000-4000-8000-00000000000a' AND performed_by IS DISTINCT FROM '8a000000-0000-4000-8000-0000000000a1'),
  0, 'C-E3 every A movement is attributed to its real caller'
);
SELECT is(
  (SELECT count(*)::int FROM public.organization_members
   WHERE organization_id = '8b000000-0000-4000-8000-00000000000a' AND invited_by IS NOT NULL),
  0, 'C-E4 membership invited_by untouched'
);

SELECT * FROM finish();
ROLLBACK;
