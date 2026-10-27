-- pgTAP isolation matrix: two organizations, every business table, reads,
-- inserts, updates and deletes per role, cross-organization references.
-- Tests only: no policy, privilege or constraint is changed. Each refused
-- operation names the mechanism that refuses it (RLS, privilege, trigger, FK).
-- Run locally with: npx supabase test db
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(160);

-- ─── Fixtures (as postgres) ──────────────────────────────────────────────────
-- Org A: admin a1, manager a2, requestors a3 and a4 · Org B: admin b1
INSERT INTO auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
VALUES
  ('72000000-0000-4000-8000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-admin@iso.test', now(), '{"full_name":"A Admin"}', now(), now()),
  ('72000000-0000-4000-8000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-manager@iso.test', now(), '{"full_name":"A Manager"}', now(), now()),
  ('72000000-0000-4000-8000-0000000000a3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-requestor@iso.test', now(), '{"full_name":"A Requestor"}', now(), now()),
  ('72000000-0000-4000-8000-0000000000a4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-requestor2@iso.test', now(), '{"full_name":"A Requestor 2"}', now(), now()),
  ('72000000-0000-4000-8000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b-admin@iso.test', now(), '{"full_name":"B Admin"}', now(), now());

INSERT INTO public.organizations (id, name, slug, created_by) VALUES
  ('71000000-0000-4000-8000-00000000000a', 'Iso Org A', 'iso-org-a', '72000000-0000-4000-8000-0000000000a1'),
  ('71000000-0000-4000-8000-00000000000b', 'Iso Org B', 'iso-org-b', '72000000-0000-4000-8000-0000000000b1');

INSERT INTO public.organization_members (organization_id, user_id, role, status) VALUES
  ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a1', 'admin', 'active'),
  ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a2', 'manager', 'active'),
  ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a3', 'requestor', 'active'),
  ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a4', 'requestor', 'active'),
  ('71000000-0000-4000-8000-00000000000b', '72000000-0000-4000-8000-0000000000b1', 'admin', 'active');

UPDATE public.profiles SET active_organization_id = '71000000-0000-4000-8000-00000000000a'
WHERE id IN ('72000000-0000-4000-8000-0000000000a1', '72000000-0000-4000-8000-0000000000a2',
             '72000000-0000-4000-8000-0000000000a3', '72000000-0000-4000-8000-0000000000a4');
UPDATE public.profiles SET active_organization_id = '71000000-0000-4000-8000-00000000000b'
WHERE id = '72000000-0000-4000-8000-0000000000b1';

INSERT INTO public.categories (id, organization_id, name) VALUES
  ('73000000-0000-4000-8000-0000000000a1', '71000000-0000-4000-8000-00000000000a', 'Cat A'),
  ('73000000-0000-4000-8000-0000000000b1', '71000000-0000-4000-8000-00000000000b', 'Cat B');
INSERT INTO public.suppliers (id, organization_id, name) VALUES
  ('74000000-0000-4000-8000-0000000000a1', '71000000-0000-4000-8000-00000000000a', 'Supplier A'),
  ('74000000-0000-4000-8000-0000000000b1', '71000000-0000-4000-8000-00000000000b', 'Supplier B');
INSERT INTO public.locations (id, organization_id, name) VALUES
  ('75000000-0000-4000-8000-0000000000a1', '71000000-0000-4000-8000-00000000000a', 'Loc A'),
  ('75000000-0000-4000-8000-0000000000a2', '71000000-0000-4000-8000-00000000000a', 'Loc A2'),
  ('75000000-0000-4000-8000-0000000000b1', '71000000-0000-4000-8000-00000000000b', 'Loc B');
-- Positive quantities: the opening-stock trigger gives each item one movement.
INSERT INTO public.items (id, organization_id, name, sku, quantity_on_hand, category_id, preferred_supplier_id, location_id) VALUES
  ('76000000-0000-4000-8000-0000000000a1', '71000000-0000-4000-8000-00000000000a', 'Item A', 'ISO-A', 5,
   '73000000-0000-4000-8000-0000000000a1', '74000000-0000-4000-8000-0000000000a1', '75000000-0000-4000-8000-0000000000a1'),
  ('76000000-0000-4000-8000-0000000000b1', '71000000-0000-4000-8000-00000000000b', 'Item B', 'ISO-B', 3,
   '73000000-0000-4000-8000-0000000000b1', '74000000-0000-4000-8000-0000000000b1', '75000000-0000-4000-8000-0000000000b1');
INSERT INTO public.purchase_orders (id, organization_id, supplier_id) VALUES
  ('77000000-0000-4000-8000-0000000000a1', '71000000-0000-4000-8000-00000000000a', '74000000-0000-4000-8000-0000000000a1'),
  ('77000000-0000-4000-8000-0000000000b1', '71000000-0000-4000-8000-00000000000b', '74000000-0000-4000-8000-0000000000b1');
INSERT INTO public.purchase_order_items (id, organization_id, purchase_order_id, item_id, quantity_ordered) VALUES
  ('78000000-0000-4000-8000-0000000000a1', '71000000-0000-4000-8000-00000000000a', '77000000-0000-4000-8000-0000000000a1', '76000000-0000-4000-8000-0000000000a1', 4),
  ('78000000-0000-4000-8000-0000000000b1', '71000000-0000-4000-8000-00000000000b', '77000000-0000-4000-8000-0000000000b1', '76000000-0000-4000-8000-0000000000b1', 4);
INSERT INTO public.inventory_requests (id, organization_id, requested_by) VALUES
  ('79000000-0000-4000-8000-0000000000a1', '71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a3'),
  ('79000000-0000-4000-8000-0000000000a2', '71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a4'),
  ('79000000-0000-4000-8000-0000000000b1', '71000000-0000-4000-8000-00000000000b', '72000000-0000-4000-8000-0000000000b1');
INSERT INTO public.request_items (id, organization_id, request_id, item_id, quantity) VALUES
  ('7a000000-0000-4000-8000-0000000000a1', '71000000-0000-4000-8000-00000000000a', '79000000-0000-4000-8000-0000000000a1', '76000000-0000-4000-8000-0000000000a1', 1),
  ('7a000000-0000-4000-8000-0000000000a2', '71000000-0000-4000-8000-00000000000a', '79000000-0000-4000-8000-0000000000a2', '76000000-0000-4000-8000-0000000000a1', 1),
  ('7a000000-0000-4000-8000-0000000000b1', '71000000-0000-4000-8000-00000000000b', '79000000-0000-4000-8000-0000000000b1', '76000000-0000-4000-8000-0000000000b1', 1);
INSERT INTO public.notifications (id, organization_id, user_id, type, title) VALUES
  ('7b000000-0000-4000-8000-0000000000a1', '71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a3', 'info', 'For A requestor'),
  ('7b000000-0000-4000-8000-0000000000a2', '71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a1', 'info', 'For A admin'),
  ('7b000000-0000-4000-8000-0000000000b1', '71000000-0000-4000-8000-00000000000b', '72000000-0000-4000-8000-0000000000b1', 'info', 'For B admin');
INSERT INTO public.custom_field_definitions (id, organization_id, name, field_type) VALUES
  ('7c000000-0000-4000-8000-0000000000a1', '71000000-0000-4000-8000-00000000000a', 'Field A', 'text'),
  ('7c000000-0000-4000-8000-0000000000b1', '71000000-0000-4000-8000-00000000000b', 'Field B', 'text');
INSERT INTO public.organization_invitations (organization_id, email, role, token_hash, invited_by) VALUES
  ('71000000-0000-4000-8000-00000000000a', 'guest-a@iso.test', 'requestor', encode(sha256('iso-inv-a'::bytea), 'hex'), '72000000-0000-4000-8000-0000000000a1'),
  ('71000000-0000-4000-8000-00000000000b', 'guest-b@iso.test', 'requestor', encode(sha256('iso-inv-b'::bytea), 'hex'), '72000000-0000-4000-8000-0000000000b1');

-- ─── S0. Every business table enforces RLS ───────────────────────────────────
SELECT is_empty(
  $$SELECT c.relname FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
      AND c.relname IN ('categories','suppliers','locations','items','purchase_orders','purchase_order_items',
                        'inventory_requests','request_items','notifications','custom_field_definitions','stock_movements')
      AND NOT c.relrowsecurity$$,
  'S0: RLS is enabled on the 11 business tables'
);

-- ─── S1. Reads: an admin of A sees A rows only ───────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"72000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.categories), ARRAY['71000000-0000-4000-8000-00000000000a'], 'S1 A admin: categories of A only');
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.suppliers), ARRAY['71000000-0000-4000-8000-00000000000a'], 'S1 A admin: suppliers of A only');
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.locations), ARRAY['71000000-0000-4000-8000-00000000000a'], 'S1 A admin: locations of A only');
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.items), ARRAY['71000000-0000-4000-8000-00000000000a'], 'S1 A admin: items of A only');
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.purchase_orders), ARRAY['71000000-0000-4000-8000-00000000000a'], 'S1 A admin: purchase orders of A only');
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.purchase_order_items), ARRAY['71000000-0000-4000-8000-00000000000a'], 'S1 A admin: purchase order items of A only');
SELECT is((SELECT count(*)::int FROM public.inventory_requests WHERE organization_id = '71000000-0000-4000-8000-00000000000a'), 2, 'S1 A admin: both A requests');
SELECT is((SELECT count(*)::int FROM public.inventory_requests WHERE organization_id = '71000000-0000-4000-8000-00000000000b'), 0, 'S1 A admin: no B request');
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.request_items), ARRAY['71000000-0000-4000-8000-00000000000a'], 'S1 A admin: request items of A only');
SELECT is((SELECT array_agg(id::text) FROM public.notifications), ARRAY['7b000000-0000-4000-8000-0000000000a2'], 'S1 A admin: only own notification');
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.custom_field_definitions), ARRAY['71000000-0000-4000-8000-00000000000a'], 'S1 A admin: custom fields of A only');
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.stock_movements), ARRAY['71000000-0000-4000-8000-00000000000a'], 'S1 A admin: stock movements of A only');
SELECT is((SELECT array_agg(id::text) FROM public.organizations), ARRAY['71000000-0000-4000-8000-00000000000a'], 'S1 A admin: organization A only');
SELECT is((SELECT count(*)::int FROM public.organization_invitations WHERE organization_id = '71000000-0000-4000-8000-00000000000a'), 1, 'S1 A admin: A invitation visible');
SELECT is((SELECT count(*)::int FROM public.organization_invitations WHERE organization_id = '71000000-0000-4000-8000-00000000000b'), 0, 'S1 A admin: no B invitation');
RESET ROLE;

-- ─── S2. Reads: an admin of B sees B rows only ───────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"72000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.categories), ARRAY['71000000-0000-4000-8000-00000000000b'], 'S2 B admin: categories of B only');
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.suppliers), ARRAY['71000000-0000-4000-8000-00000000000b'], 'S2 B admin: suppliers of B only');
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.locations), ARRAY['71000000-0000-4000-8000-00000000000b'], 'S2 B admin: locations of B only');
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.items), ARRAY['71000000-0000-4000-8000-00000000000b'], 'S2 B admin: items of B only');
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.purchase_orders), ARRAY['71000000-0000-4000-8000-00000000000b'], 'S2 B admin: purchase orders of B only');
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.purchase_order_items), ARRAY['71000000-0000-4000-8000-00000000000b'], 'S2 B admin: purchase order items of B only');
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.inventory_requests), ARRAY['71000000-0000-4000-8000-00000000000b'], 'S2 B admin: requests of B only');
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.request_items), ARRAY['71000000-0000-4000-8000-00000000000b'], 'S2 B admin: request items of B only');
SELECT is((SELECT array_agg(id::text) FROM public.notifications), ARRAY['7b000000-0000-4000-8000-0000000000b1'], 'S2 B admin: only own notification');
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.custom_field_definitions), ARRAY['71000000-0000-4000-8000-00000000000b'], 'S2 B admin: custom fields of B only');
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.stock_movements), ARRAY['71000000-0000-4000-8000-00000000000b'], 'S2 B admin: stock movements of B only');
SELECT is((SELECT array_agg(id::text) FROM public.organizations), ARRAY['71000000-0000-4000-8000-00000000000b'], 'S2 B admin: organization B only');
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.organization_members), ARRAY['71000000-0000-4000-8000-00000000000b'], 'S2 B admin: memberships of B only');
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.organization_invitations), ARRAY['71000000-0000-4000-8000-00000000000b'], 'S2 B admin: invitations of B only');
SELECT is((SELECT count(*)::int FROM public.profiles WHERE id::text LIKE '72000000-%' AND id <> '72000000-0000-4000-8000-0000000000b1'), 0, 'S2 B admin: no profile of A members');
RESET ROLE;

-- ─── S3. Reads restricted inside A for a requestor ───────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"72000000-0000-4000-8000-0000000000a3","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT array_agg(id::text) FROM public.inventory_requests), ARRAY['79000000-0000-4000-8000-0000000000a1'], 'S3 requestor: only own request');
SELECT is((SELECT array_agg(id::text) FROM public.request_items), ARRAY['7a000000-0000-4000-8000-0000000000a1'], 'S3 requestor: only items of own request');
SELECT is((SELECT array_agg(id::text) FROM public.notifications), ARRAY['7b000000-0000-4000-8000-0000000000a1'], 'S3 requestor: only own notification');
SELECT is((SELECT count(*)::int FROM public.items), 1, 'S3 requestor: reads the A catalog');
SELECT is((SELECT count(*)::int FROM public.organization_invitations), 0, 'S3 requestor: no invitation visible');
SELECT is((SELECT count(*)::int FROM public.organization_members), 4, 'S3 requestor: the 4 A memberships');
SELECT is((SELECT array_agg(DISTINCT organization_id::text) FROM public.organization_members), ARRAY['71000000-0000-4000-8000-00000000000a'], 'S3 requestor: memberships of A only');
SELECT is((SELECT count(*)::int FROM public.profiles WHERE id::text LIKE '72000000-%'), 4, 'S3 requestor: profiles of the 4 A members');
SELECT is((SELECT count(*)::int FROM public.profiles WHERE id = '72000000-0000-4000-8000-0000000000b1'), 0, 'S3 requestor: no profile of B admin');
SELECT is((SELECT array_agg(user_id::text) FROM public.user_roles), ARRAY['72000000-0000-4000-8000-0000000000a3'], 'S3 requestor: only own legacy role');
SELECT throws_ok($$SELECT count(*) FROM public.email_verification_tracking$$, '42501', NULL, 'S3 email_verification_tracking: no privilege for authenticated');
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"72000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.organization_invitations), 0, 'S3 manager: no invitation visible (admins only)');
SELECT is((SELECT count(*)::int FROM public.inventory_requests), 2, 'S3 manager: all A requests');
RESET ROLE;

-- ─── S4. anon ────────────────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SET LOCAL ROLE anon;
SELECT is(
  (SELECT (SELECT count(*) FROM public.categories) + (SELECT count(*) FROM public.suppliers) + (SELECT count(*) FROM public.locations)
        + (SELECT count(*) FROM public.items) + (SELECT count(*) FROM public.purchase_orders) + (SELECT count(*) FROM public.purchase_order_items)
        + (SELECT count(*) FROM public.inventory_requests) + (SELECT count(*) FROM public.request_items) + (SELECT count(*) FROM public.notifications)
        + (SELECT count(*) FROM public.custom_field_definitions) + (SELECT count(*) FROM public.stock_movements) + (SELECT count(*) FROM public.profiles))::int,
  0, 'S4 anon: zero rows from every business table and profiles (RLS, no anon policy)'
);
SELECT throws_ok($$SELECT count(*) FROM public.organizations$$, '42501', NULL, 'S4 anon: organizations not readable (privilege)');
SELECT throws_ok($$SELECT count(*) FROM public.organization_members$$, '42501', NULL, 'S4 anon: organization_members not readable (privilege)');
SELECT throws_ok(
  $$INSERT INTO public.categories (organization_id, name) VALUES ('71000000-0000-4000-8000-00000000000a', 'anon cat')$$,
  '42501', NULL, 'S4 anon: insert refused (RLS, no anon policy)'
);
SELECT throws_ok(
  $$INSERT INTO public.stock_movements (organization_id, item_id, quantity, direction, movement_type, resulting_quantity)
    VALUES ('71000000-0000-4000-8000-00000000000a', '76000000-0000-4000-8000-0000000000a1', 1, 'in', 'received', 6)$$,
  '42501', NULL, 'S4 anon: direct stock movement insert refused (privilege)'
);
WITH u AS (UPDATE public.items SET name = 'anon edit' RETURNING 1) SELECT is(count(*)::int, 0, 'S4 anon: update affects zero rows (RLS)') FROM u;
RESET ROLE;

-- ─── S5. Inserts as a manager of A ───────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"72000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok($$INSERT INTO public.categories (organization_id, name) VALUES ('71000000-0000-4000-8000-00000000000a', 'Mgr cat A')$$, 'S5 manager: category in A');
SELECT throws_ok($$INSERT INTO public.categories (organization_id, name) VALUES ('71000000-0000-4000-8000-00000000000b', 'Mgr cat B')$$, '42501', NULL, 'S5 manager: category in B refused (RLS)');
SELECT throws_ok($$INSERT INTO public.suppliers (organization_id, name) VALUES ('71000000-0000-4000-8000-00000000000b', 'Mgr sup B')$$, '42501', NULL, 'S5 manager: supplier in B refused (RLS)');
SELECT throws_ok($$INSERT INTO public.locations (organization_id, name) VALUES ('71000000-0000-4000-8000-00000000000b', 'Mgr loc B')$$, '42501', NULL, 'S5 manager: location in B refused (RLS)');
SELECT throws_ok($$INSERT INTO public.items (organization_id, name, sku) VALUES ('71000000-0000-4000-8000-00000000000b', 'Mgr item B', 'ISO-MB')$$, '42501', NULL, 'S5 manager: item in B refused (RLS)');
SELECT throws_ok(
  $$INSERT INTO public.items (organization_id, name, sku, category_id) VALUES ('71000000-0000-4000-8000-00000000000a', 'X', 'ISO-X1', '73000000-0000-4000-8000-0000000000b1')$$,
  '23503', NULL, 'S5 manager: item of A pointing to a B category refused (composite FK)'
);
SELECT throws_ok(
  $$INSERT INTO public.items (organization_id, name, sku, preferred_supplier_id) VALUES ('71000000-0000-4000-8000-00000000000a', 'X', 'ISO-X2', '74000000-0000-4000-8000-0000000000b1')$$,
  '23503', NULL, 'S5 manager: item of A pointing to a B supplier refused (composite FK)'
);
SELECT throws_ok(
  $$INSERT INTO public.items (organization_id, name, sku, location_id) VALUES ('71000000-0000-4000-8000-00000000000a', 'X', 'ISO-X3', '75000000-0000-4000-8000-0000000000b1')$$,
  '23503', NULL, 'S5 manager: item of A pointing to a B location refused (composite FK)'
);
SELECT throws_ok(
  $$INSERT INTO public.purchase_orders (organization_id, supplier_id) VALUES ('71000000-0000-4000-8000-00000000000a', '74000000-0000-4000-8000-0000000000b1')$$,
  '23503', NULL, 'S5 manager: purchase order of A with a B supplier refused (composite FK)'
);
SELECT throws_ok(
  $$INSERT INTO public.purchase_orders (organization_id, supplier_id) VALUES ('71000000-0000-4000-8000-00000000000b', '74000000-0000-4000-8000-0000000000b1')$$,
  '42501', NULL, 'S5 manager: purchase order in B refused (RLS)'
);
SELECT throws_ok(
  $$INSERT INTO public.purchase_order_items (organization_id, purchase_order_id, item_id, quantity_ordered)
    VALUES ('71000000-0000-4000-8000-00000000000a', '77000000-0000-4000-8000-0000000000b1', '76000000-0000-4000-8000-0000000000a1', 1)$$,
  '23503', NULL, 'S5 manager: line of A on a B purchase order refused (composite FK)'
);
SELECT throws_ok(
  $$INSERT INTO public.purchase_order_items (organization_id, purchase_order_id, item_id, quantity_ordered)
    VALUES ('71000000-0000-4000-8000-00000000000a', '77000000-0000-4000-8000-0000000000a1', '76000000-0000-4000-8000-0000000000b1', 1)$$,
  '23503', NULL, 'S5 manager: line of A for a B item refused (composite FK)'
);
SELECT throws_ok(
  $$INSERT INTO public.purchase_order_items (organization_id, purchase_order_id, item_id, quantity_ordered)
    VALUES ('71000000-0000-4000-8000-00000000000b', '77000000-0000-4000-8000-0000000000b1', '76000000-0000-4000-8000-0000000000b1', 1)$$,
  '42501', NULL, 'S5 manager: purchase order line in B refused (RLS)'
);
SELECT throws_ok(
  $$INSERT INTO public.custom_field_definitions (organization_id, name, field_type) VALUES ('71000000-0000-4000-8000-00000000000a', 'Mgr field', 'text')$$,
  '42501', NULL, 'S5 manager: custom field refused (admins only, RLS)'
);
SELECT lives_ok(
  $$INSERT INTO public.notifications (organization_id, user_id, type, title) VALUES ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a3', 'info', 'To requestor')$$,
  'S5 manager: notification to an A member'
);
SELECT throws_ok(
  $$INSERT INTO public.notifications (organization_id, user_id, type, title) VALUES ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000b1', 'info', 'To outsider')$$,
  '42501', NULL, 'S5 manager: notification in A to a non-member refused (RLS)'
);
SELECT throws_ok(
  $$INSERT INTO public.notifications (organization_id, user_id, type, title) VALUES ('71000000-0000-4000-8000-00000000000b', '72000000-0000-4000-8000-0000000000b1', 'info', 'Into B')$$,
  '42501', NULL, 'S5 manager: notification in B refused (RLS)'
);
SELECT throws_ok(
  $$INSERT INTO public.stock_movements (organization_id, item_id, quantity, direction, movement_type, resulting_quantity)
    VALUES ('71000000-0000-4000-8000-00000000000a', '76000000-0000-4000-8000-0000000000a1', 50, 'in', 'received', 55)$$,
  '42501', NULL, 'S5 manager: direct stock movement insert refused (privilege, RPC only)'
);
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"72000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$INSERT INTO public.custom_field_definitions (organization_id, name, field_type, category_id)
    VALUES ('71000000-0000-4000-8000-00000000000a', 'Admin field', 'text', '73000000-0000-4000-8000-0000000000b1')$$,
  '23503', NULL, 'S5 admin: custom field of A on a B category refused (composite FK)'
);
SELECT lives_ok(
  $$INSERT INTO public.custom_field_definitions (organization_id, name, field_type, category_id)
    VALUES ('71000000-0000-4000-8000-00000000000a', 'Admin field', 'text', '73000000-0000-4000-8000-0000000000a1')$$,
  'S5 admin: custom field in A'
);
RESET ROLE;

-- ─── S6. Inserts as a requestor of A ─────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"72000000-0000-4000-8000-0000000000a3","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$INSERT INTO public.categories (organization_id, name) VALUES ('71000000-0000-4000-8000-00000000000a', 'Req cat')$$, '42501', NULL, 'S6 requestor: category refused (RLS)');
SELECT throws_ok($$INSERT INTO public.items (organization_id, name, sku) VALUES ('71000000-0000-4000-8000-00000000000a', 'Req item', 'ISO-R')$$, '42501', NULL, 'S6 requestor: item refused (RLS)');
SELECT throws_ok(
  $$INSERT INTO public.purchase_orders (organization_id, supplier_id) VALUES ('71000000-0000-4000-8000-00000000000a', '74000000-0000-4000-8000-0000000000a1')$$,
  '42501', NULL, 'S6 requestor: purchase order refused (RLS)'
);
SELECT lives_ok(
  $$INSERT INTO public.inventory_requests (id, organization_id, requested_by)
    VALUES ('79000000-0000-4000-8000-0000000000a9', '71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a3')$$,
  'S6 requestor: own pending request in A'
);
SELECT throws_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by) VALUES ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a1')$$,
  '42501', NULL, 'S6 requestor: request on behalf of someone else refused (RLS)'
);
SELECT throws_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by) VALUES ('71000000-0000-4000-8000-00000000000b', '72000000-0000-4000-8000-0000000000a3')$$,
  '42501', NULL, 'S6 requestor: request in B refused (RLS)'
);
SELECT lives_ok(
  $$INSERT INTO public.request_items (organization_id, request_id, item_id, quantity)
    VALUES ('71000000-0000-4000-8000-00000000000a', '79000000-0000-4000-8000-0000000000a1', '76000000-0000-4000-8000-0000000000a1', 2)$$,
  'S6 requestor: line on own pending request'
);
SELECT throws_ok(
  $$INSERT INTO public.request_items (organization_id, request_id, item_id, quantity)
    VALUES ('71000000-0000-4000-8000-00000000000a', '79000000-0000-4000-8000-0000000000a2', '76000000-0000-4000-8000-0000000000a1', 2)$$,
  '42501', NULL, 'S6 requestor: line on another requestor request refused (RLS)'
);
SELECT throws_ok(
  $$INSERT INTO public.request_items (organization_id, request_id, item_id, quantity)
    VALUES ('71000000-0000-4000-8000-00000000000a', '79000000-0000-4000-8000-0000000000a1', '76000000-0000-4000-8000-0000000000b1', 2)$$,
  '23503', NULL, 'S6 requestor: line for a B item refused (composite FK; RLS passes)'
);
SELECT throws_ok(
  $$INSERT INTO public.request_items (organization_id, request_id, item_id, quantity)
    VALUES ('71000000-0000-4000-8000-00000000000b', '79000000-0000-4000-8000-0000000000b1', '76000000-0000-4000-8000-0000000000b1', 2)$$,
  '42501', NULL, 'S6 requestor: line in B refused (RLS)'
);
SELECT lives_ok(
  $$INSERT INTO public.notifications (organization_id, user_id, type, title) VALUES ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a3', 'info', 'Self note')$$,
  'S6 requestor: notification to self'
);
SELECT throws_ok(
  $$INSERT INTO public.notifications (organization_id, user_id, type, title) VALUES ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a1', 'info', 'To admin')$$,
  '42501', NULL, 'S6 requestor: notification to another member refused (RLS)'
);

-- ─── S7. AUD01-001: a requestor must not create an already-reviewed request ──
-- Expected secure behaviour: refused. These assertions fail while AUD01-001 is open.
SELECT throws_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by, status)
    VALUES ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a3', 'approved')$$,
  '42501', NULL, 'AUD01-001: requestor cannot insert an approved request'
);
SELECT throws_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by, status)
    VALUES ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a3', 'fulfilled')$$,
  '42501', NULL, 'AUD01-001: requestor cannot insert a fulfilled request'
);
SELECT throws_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by, reviewed_by)
    VALUES ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a3', '72000000-0000-4000-8000-0000000000b1')$$,
  '42501', NULL, 'AUD01-001: requestor cannot set reviewed_by (here a user of another organization)'
);
SELECT throws_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by, reviewed_at)
    VALUES ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a3', now())$$,
  '42501', NULL, 'AUD01-001: requestor cannot set reviewed_at'
);
-- Regression around the fix: explicit legitimate values pass, other bypasses fail.
SELECT lives_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by, status, reviewed_by, reviewed_at)
    VALUES ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a3', 'pending', NULL, NULL)$$,
  'AUD01-001: requestor can send pending with explicit NULL review fields'
);
SELECT throws_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by, status)
    VALUES ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a3', 'partially_fulfilled')$$,
  '42501', NULL, 'AUD01-001: requestor cannot insert any other non-pending status'
);
SELECT throws_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by, reviewed_by)
    VALUES ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a3', '72000000-0000-4000-8000-0000000000a3')$$,
  '42501', NULL, 'AUD01-001: requestor cannot set reviewed_by to self'
);
SELECT throws_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by, status)
    VALUES ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a3', NULL)$$,
  '42501', NULL, 'AUD01-001: explicit NULL status refused (RLS WITH CHECK, before NOT NULL)'
);
RESET ROLE;

-- Admins and managers keep their existing insert behaviour.
SELECT set_config('request.jwt.claims', '{"sub":"72000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by) VALUES ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a2')$$,
  'AUD01-001: manager can create own pending request'
);
SELECT throws_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by, status, reviewed_by, reviewed_at)
    VALUES ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a2', 'approved', '72000000-0000-4000-8000-0000000000a2', now())$$,
  '42501', NULL, 'AUD01-005: manager cannot insert a self-approved request (self-review trigger)'
);
SELECT throws_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by) VALUES ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a3')$$,
  '42501', NULL, 'AUD01-001: manager still cannot create a request on behalf of a requestor'
);
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"72000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by) VALUES ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a1')$$,
  'AUD01-001: admin can create own pending request'
);
WITH u AS (UPDATE public.inventory_requests SET status = 'approved', reviewed_by = '72000000-0000-4000-8000-0000000000a1', reviewed_at = now()
           WHERE id = '79000000-0000-4000-8000-0000000000a9' RETURNING 1)
SELECT is(count(*)::int, 1, 'AUD01-001: admin can still approve a requestor request (review path)') FROM u;
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"72000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by, status)
    VALUES ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000b1', 'approved')$$,
  '42501', NULL, 'AUD01-001: admin of B cannot insert an approved request into A'
);
RESET ROLE;

-- ─── S8. Cross-organization inserts by an admin of B ─────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"72000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$INSERT INTO public.categories (organization_id, name) VALUES ('71000000-0000-4000-8000-00000000000a', 'B into A')$$, '42501', NULL, 'S8 B admin: category into A refused (RLS)');
SELECT throws_ok($$INSERT INTO public.items (organization_id, name, sku) VALUES ('71000000-0000-4000-8000-00000000000a', 'B into A', 'ISO-BA')$$, '42501', NULL, 'S8 B admin: item into A refused (RLS)');
SELECT throws_ok(
  $$INSERT INTO public.custom_field_definitions (organization_id, name, field_type) VALUES ('71000000-0000-4000-8000-00000000000a', 'B into A', 'text')$$,
  '42501', NULL, 'S8 B admin: custom field into A refused (RLS)'
);
SELECT throws_ok(
  $$INSERT INTO public.inventory_requests (organization_id, requested_by) VALUES ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000b1')$$,
  '42501', NULL, 'S8 B admin: request into A refused (RLS)'
);
SELECT throws_ok(
  $$INSERT INTO public.notifications (organization_id, user_id, type, title) VALUES ('71000000-0000-4000-8000-00000000000a', '72000000-0000-4000-8000-0000000000a1', 'info', 'B into A')$$,
  '42501', NULL, 'S8 B admin: notification into A refused (RLS)'
);
RESET ROLE;

-- ─── S9. Updates: other organization, organization_id, references ───────────
SELECT set_config('request.jwt.claims', '{"sub":"72000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
WITH u AS (UPDATE public.categories SET name = 'hijack' WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S9 manager: B categories, zero rows updated (RLS)') FROM u;
WITH u AS (UPDATE public.suppliers SET name = 'hijack' WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S9 manager: B suppliers, zero rows updated (RLS)') FROM u;
WITH u AS (UPDATE public.locations SET name = 'hijack' WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S9 manager: B locations, zero rows updated (RLS)') FROM u;
WITH u AS (UPDATE public.items SET name = 'hijack' WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S9 manager: B items, zero rows updated (RLS)') FROM u;
WITH u AS (UPDATE public.purchase_orders SET notes = 'hijack' WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S9 manager: B purchase orders, zero rows updated (RLS)') FROM u;
WITH u AS (UPDATE public.purchase_order_items SET quantity_ordered = 99 WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S9 manager: B order lines, zero rows updated (RLS)') FROM u;
WITH u AS (UPDATE public.inventory_requests SET status = 'declined' WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S9 manager: B requests, zero rows updated (RLS)') FROM u;
WITH u AS (UPDATE public.request_items SET quantity = 99 WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S9 manager: B request lines, zero rows updated (RLS)') FROM u;
WITH u AS (UPDATE public.notifications SET is_read = true WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S9 manager: B notifications, zero rows updated (RLS)') FROM u;
WITH u AS (UPDATE public.custom_field_definitions SET name = 'hijack' WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S9 manager: B custom fields, zero rows updated (RLS)') FROM u;
SELECT throws_ok(
  $$UPDATE public.categories SET organization_id = '71000000-0000-4000-8000-00000000000b' WHERE id = '73000000-0000-4000-8000-0000000000a1'$$,
  '42501', 'organization_id_immutable: cannot transfer a record to another organization', 'S9 manager: moving a category to B refused (immutability trigger)'
);
SELECT throws_ok(
  $$UPDATE public.items SET organization_id = '71000000-0000-4000-8000-00000000000b' WHERE id = '76000000-0000-4000-8000-0000000000a1'$$,
  '42501', 'organization_id_immutable: cannot transfer a record to another organization', 'S9 manager: moving an item to B refused (immutability trigger)'
);
SELECT throws_ok(
  $$UPDATE public.items SET category_id = '73000000-0000-4000-8000-0000000000b1' WHERE id = '76000000-0000-4000-8000-0000000000a1'$$,
  '23503', NULL, 'S9 manager: item of A re-pointed to a B category refused (composite FK)'
);
SELECT throws_ok(
  $$UPDATE public.items SET location_id = '75000000-0000-4000-8000-0000000000b1' WHERE id = '76000000-0000-4000-8000-0000000000a1'$$,
  '23503', NULL, 'S9 manager: item of A re-pointed to a B location refused (composite FK)'
);
SELECT throws_ok(
  $$UPDATE public.purchase_orders SET supplier_id = '74000000-0000-4000-8000-0000000000b1' WHERE id = '77000000-0000-4000-8000-0000000000a1'$$,
  '23503', NULL, 'S9 manager: purchase order of A re-pointed to a B supplier refused (composite FK)'
);
SELECT throws_ok(
  $$UPDATE public.request_items SET request_id = '79000000-0000-4000-8000-0000000000b1' WHERE id = '7a000000-0000-4000-8000-0000000000a1'$$,
  '42501', NULL, 'S9 manager: request line of A moved to a B request refused (RLS WITH CHECK, before the composite FK)'
);
SELECT throws_ok(
  $$UPDATE public.items SET quantity_on_hand = 500 WHERE id = '76000000-0000-4000-8000-0000000000a1'$$,
  '42501', NULL, 'S9 manager: direct quantity change refused (trigger, movements only)'
);
WITH u AS (UPDATE public.categories SET name = 'Cat A renamed' WHERE id = '73000000-0000-4000-8000-0000000000a1' RETURNING 1) SELECT is(count(*)::int, 1, 'S9 manager: own category updated') FROM u;
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"72000000-0000-4000-8000-0000000000a3","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
WITH u AS (UPDATE public.categories SET name = 'req edit' WHERE organization_id = '71000000-0000-4000-8000-00000000000a' RETURNING 1) SELECT is(count(*)::int, 0, 'S9 requestor: A categories, zero rows updated (RLS)') FROM u;
WITH u AS (UPDATE public.inventory_requests SET status = 'approved' WHERE id = '79000000-0000-4000-8000-0000000000a1' RETURNING 1) SELECT is(count(*)::int, 0, 'S9 requestor: cannot approve own request (RLS)') FROM u;
WITH u AS (UPDATE public.notifications SET is_read = true WHERE id = '7b000000-0000-4000-8000-0000000000a1' RETURNING 1) SELECT is(count(*)::int, 1, 'S9 requestor: own notification marked read') FROM u;
WITH u AS (UPDATE public.notifications SET is_read = true WHERE id = '7b000000-0000-4000-8000-0000000000a2' RETURNING 1) SELECT is(count(*)::int, 0, 'S9 requestor: admin notification, zero rows updated (RLS)') FROM u;
SELECT throws_ok(
  $$UPDATE public.notifications SET user_id = '72000000-0000-4000-8000-0000000000a1' WHERE id = '7b000000-0000-4000-8000-0000000000a1'$$,
  '42501', NULL, 'S9 requestor: re-assigning own notification to another user refused (RLS WITH CHECK)'
);
WITH u AS (UPDATE public.profiles SET full_name = 'hijack' WHERE id = '72000000-0000-4000-8000-0000000000a1' RETURNING 1) SELECT is(count(*)::int, 0, 'S9 requestor: another profile, zero rows updated (RLS)') FROM u;
SELECT throws_ok(
  $$UPDATE public.profiles SET active_organization_id = '71000000-0000-4000-8000-00000000000b' WHERE id = '72000000-0000-4000-8000-0000000000a3'$$,
  '42501', NULL, 'S9 requestor: active organization set to B refused (RLS WITH CHECK)'
);
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"72000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
WITH u AS (UPDATE public.organizations SET name = 'hijack' WHERE id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S9 A admin: organization B, zero rows updated (RLS)') FROM u;
WITH u AS (UPDATE public.organization_members SET role = 'requestor' WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S9 A admin: B memberships, zero rows updated (RLS)') FROM u;
RESET ROLE;

-- ─── S10. Deletes ────────────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"72000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
WITH d AS (DELETE FROM public.categories WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S10 manager: B categories, zero rows deleted (RLS)') FROM d;
WITH d AS (DELETE FROM public.suppliers WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S10 manager: B suppliers, zero rows deleted (RLS)') FROM d;
WITH d AS (DELETE FROM public.items WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S10 manager: B items, zero rows deleted (RLS)') FROM d;
WITH d AS (DELETE FROM public.purchase_orders WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S10 manager: B purchase orders, zero rows deleted (RLS)') FROM d;
WITH d AS (DELETE FROM public.purchase_order_items WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S10 manager: B order lines, zero rows deleted (RLS)') FROM d;
WITH d AS (DELETE FROM public.request_items WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S10 manager: B request lines, zero rows deleted (RLS)') FROM d;
WITH d AS (DELETE FROM public.notifications WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S10 manager: B notifications, zero rows deleted (RLS)') FROM d;
WITH d AS (DELETE FROM public.locations WHERE id = '75000000-0000-4000-8000-0000000000a2' RETURNING 1) SELECT is(count(*)::int, 0, 'S10 manager: A location, zero rows deleted (admins only, RLS)') FROM d;
WITH d AS (DELETE FROM public.custom_field_definitions WHERE id = '7c000000-0000-4000-8000-0000000000a1' RETURNING 1) SELECT is(count(*)::int, 0, 'S10 manager: A custom field, zero rows deleted (admins only, RLS)') FROM d;
WITH d AS (DELETE FROM public.inventory_requests WHERE id = '79000000-0000-4000-8000-0000000000a2' RETURNING 1) SELECT is(count(*)::int, 0, 'S10 manager: A request, zero rows deleted (admins only, RLS)') FROM d;
SELECT throws_ok(
  $$DELETE FROM public.items WHERE id = '76000000-0000-4000-8000-0000000000a1'$$,
  '23503', NULL, 'S10 manager: item with stock history not deletable (FK, history kept)'
);
SELECT throws_ok(
  $$DELETE FROM public.suppliers WHERE id = '74000000-0000-4000-8000-0000000000a1'$$,
  '23503', NULL, 'S10 manager: supplier with a purchase order not deletable (FK RESTRICT)'
);
SELECT throws_ok(
  $$DELETE FROM public.stock_movements WHERE organization_id = '71000000-0000-4000-8000-00000000000a'$$,
  '42501', NULL, 'S10 manager: stock movements not deletable (privilege)'
);
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"72000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
WITH d AS (DELETE FROM public.locations WHERE id = '75000000-0000-4000-8000-0000000000a2' RETURNING 1) SELECT is(count(*)::int, 1, 'S10 admin: A location deleted') FROM d;
WITH d AS (DELETE FROM public.inventory_requests WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S10 A admin: B requests, zero rows deleted (RLS)') FROM d;
WITH d AS (DELETE FROM public.organization_invitations WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S10 A admin: B invitations, zero rows deleted (RLS)') FROM d;
WITH d AS (DELETE FROM public.organization_members WHERE organization_id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S10 A admin: B memberships, zero rows deleted (RLS)') FROM d;
WITH d AS (DELETE FROM public.organizations WHERE id = '71000000-0000-4000-8000-00000000000b' RETURNING 1) SELECT is(count(*)::int, 0, 'S10 A admin: organization B, zero rows deleted (RLS)') FROM d;
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"72000000-0000-4000-8000-0000000000a3","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
WITH d AS (DELETE FROM public.inventory_requests WHERE id = '79000000-0000-4000-8000-0000000000a1' RETURNING 1) SELECT is(count(*)::int, 0, 'S10 requestor: own request, zero rows deleted (admins only, RLS)') FROM d;
WITH d AS (DELETE FROM public.items WHERE organization_id = '71000000-0000-4000-8000-00000000000a' RETURNING 1) SELECT is(count(*)::int, 0, 'S10 requestor: A items, zero rows deleted (RLS)') FROM d;
RESET ROLE;

-- ─── S11. RPC restrictions across organizations ─────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"72000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT public.record_stock_movement('71000000-0000-4000-8000-00000000000b', '76000000-0000-4000-8000-0000000000b1', 'shipped', 1)$$,
  '42501', 'forbidden_not_org_manager', 'S11 A manager: stock movement in B refused'
);
SELECT throws_ok(
  $$SELECT public.record_stock_movement('71000000-0000-4000-8000-00000000000a', '76000000-0000-4000-8000-0000000000b1', 'shipped', 1)$$,
  'P0002', 'item_not_found', 'S11 A manager: B item through A refused'
);
SELECT throws_ok(
  $$SELECT * FROM public.list_organization_members('71000000-0000-4000-8000-00000000000a')$$,
  '42501', 'forbidden_not_org_admin', 'S11 A manager: member listing refused (admins only)'
);
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"72000000-0000-4000-8000-0000000000a3","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT public.record_stock_movement('71000000-0000-4000-8000-00000000000a', '76000000-0000-4000-8000-0000000000a1', 'received', 1)$$,
  '42501', 'forbidden_not_org_manager', 'S11 requestor: stock movement refused'
);
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"72000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT * FROM public.list_organization_members('71000000-0000-4000-8000-00000000000a')$$,
  '42501', 'forbidden_not_org_admin', 'S11 B admin: listing A members refused'
);
SELECT throws_ok(
  $$SELECT public.create_organization_invitation('71000000-0000-4000-8000-00000000000a', 'x@iso.test', 'admin', encode(sha256('iso-x'::bytea), 'hex'), 24)$$,
  '42501', 'forbidden_not_org_admin', 'S11 B admin: inviting into A refused'
);
RESET ROLE;

SET LOCAL ROLE anon;
SELECT throws_ok(
  $$SELECT public.record_stock_movement('71000000-0000-4000-8000-00000000000a', '76000000-0000-4000-8000-0000000000a1', 'received', 1)$$,
  '42501', NULL, 'S11 anon: record_stock_movement not executable (privilege)'
);
RESET ROLE;

-- ─── S12. Data unchanged after all refused operations (as postgres) ─────────
SELECT is((SELECT name FROM public.categories WHERE id = '73000000-0000-4000-8000-0000000000b1'), 'Cat B', 'S12 B category unchanged');
SELECT is((SELECT quantity_on_hand || '/' || organization_id FROM public.items WHERE id = '76000000-0000-4000-8000-0000000000a1'), '5/71000000-0000-4000-8000-00000000000a', 'S12 A item quantity and organization unchanged');
SELECT is((SELECT count(*)::int FROM public.stock_movements WHERE organization_id = '71000000-0000-4000-8000-00000000000a'), 1, 'S12 A movements unchanged (opening only)');
SELECT is((SELECT name FROM public.organizations WHERE id = '71000000-0000-4000-8000-00000000000b'), 'Iso Org B', 'S12 organization B unchanged');
SELECT is((SELECT status FROM public.inventory_requests WHERE id = '79000000-0000-4000-8000-0000000000b1'), 'pending', 'S12 B request unchanged');

SELECT * FROM finish();
ROLLBACK;
