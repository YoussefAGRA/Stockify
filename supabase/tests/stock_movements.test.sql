-- pgTAP tests for 20261026100000_record_stock_movement.sql.
-- Run locally with: npx supabase test db
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(39);

-- ─── Fixtures (as postgres) ──────────────────────────────────────────────────
-- A: admin org1 · M: manager org1 · R: requestor org1 · D: admin org2
INSERT INTO auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
VALUES
  ('d0000000-0000-4000-8000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@mov.test', now(), '{}', now(), now()),
  ('d0000000-0000-4000-8000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'manager@mov.test', now(), '{}', now(), now()),
  ('d0000000-0000-4000-8000-00000000000c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'requestor@mov.test', now(), '{}', now(), now()),
  ('d0000000-0000-4000-8000-00000000000d', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'outsider@mov.test', now(), '{}', now(), now());

INSERT INTO public.organizations (id, name, slug, created_by) VALUES
  ('e0000000-0000-4000-8000-000000000001', 'Mov Org One', 'mov-org-one', 'd0000000-0000-4000-8000-00000000000a'),
  ('e0000000-0000-4000-8000-000000000002', 'Mov Org Two', 'mov-org-two', 'd0000000-0000-4000-8000-00000000000d');

INSERT INTO public.organization_members (organization_id, user_id, role, status) VALUES
  ('e0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-00000000000a', 'admin', 'active'),
  ('e0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-00000000000b', 'manager', 'active'),
  ('e0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-00000000000c', 'requestor', 'active'),
  ('e0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-00000000000d', 'admin', 'active');

INSERT INTO public.locations (id, organization_id, name) VALUES
  ('f1000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', 'Org1 Main'),
  ('f1000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000001', 'Org1 Annex'),
  ('f1000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000002', 'Org2 Main');

INSERT INTO public.items (id, organization_id, name, sku, quantity_on_hand, location_id) VALUES
  ('f2000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', 'Org1 Bolt', 'MOV-1', 10, 'f1000000-0000-4000-8000-000000000001'),
  ('f2000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000002', 'Org2 Nut', 'MOV-2', 5, 'f1000000-0000-4000-8000-000000000003');

-- ─── T1. Privileges ──────────────────────────────────────────────────────────
SELECT ok(NOT has_function_privilege('anon', 'public.record_stock_movement(uuid, uuid, text, integer, text, uuid, uuid, text)', 'execute'), 'anon cannot execute record_stock_movement');
SELECT ok(has_function_privilege('authenticated', 'public.record_stock_movement(uuid, uuid, text, integer, text, uuid, uuid, text)', 'execute'), 'authenticated can execute record_stock_movement');
SELECT ok(NOT has_table_privilege('authenticated', 'public.stock_movements', 'INSERT'), 'authenticated cannot insert movements directly');
SELECT ok(NOT has_table_privilege('authenticated', 'public.stock_movements', 'UPDATE'), 'authenticated cannot update movements');
SELECT ok(NOT has_table_privilege('authenticated', 'public.stock_movements', 'DELETE'), 'authenticated cannot delete movements');
SELECT has_trigger('public', 'items', 'trg_items_quantity_via_movement', 'items has the quantity guard trigger');
SELECT ok(has_table_privilege('authenticated', 'public.items', 'UPDATE'), 'authenticated keeps UPDATE on items for other columns (RLS decides)');

-- ─── T2. Sign constraints ────────────────────────────────────────────────────
SELECT ok(EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'items_quantity_on_hand_nonnegative'), 'items.quantity_on_hand >= 0 is enforced');
SELECT ok(EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_movements_quantity_positive'), 'stock_movements.quantity > 0 is enforced');
SELECT ok(EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_movements_resulting_quantity_nonnegative'), 'stock_movements.resulting_quantity >= 0 is enforced');

-- ─── T3. A receipt increases stock (manager) ─────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$SELECT public.record_stock_movement('e0000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'received', 5, NULL, NULL, NULL, 'PO-1')$$,
  'a manager records a receipt'
);
RESET ROLE;
SELECT is((SELECT quantity_on_hand FROM public.items WHERE id = 'f2000000-0000-4000-8000-000000000001'), 15, 'receipt: 10 + 5 = 15');
SELECT is(
  (SELECT direction || '/' || movement_type || '/' || quantity || '/' || resulting_quantity || '/' || (performed_by = 'd0000000-0000-4000-8000-00000000000b') || '/' || reference_note
   FROM public.stock_movements WHERE item_id = 'f2000000-0000-4000-8000-000000000001' AND movement_type = 'received'),
  'in/received/5/15/true/PO-1',
  'the movement row records direction, type, magnitude, resulting quantity, caller and note'
);

-- ─── T4. A shipment decreases stock (admin) ──────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT resulting_quantity FROM public.record_stock_movement('e0000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'shipped', 4)),
  11, 'shipment returns the resulting quantity 15 - 4 = 11'
);
SELECT is((SELECT quantity_on_hand FROM public.items WHERE id = 'f2000000-0000-4000-8000-000000000001'), 11, 'shipment: stock is 11');

-- ─── T5. Adjustments need a direction and a reason ───────────────────────────
SELECT throws_ok(
  $$SELECT public.record_stock_movement('e0000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'adjusted', 2, NULL, NULL, NULL, 'count')$$,
  '22023', 'invalid_direction', 'an adjustment without direction is refused'
);
SELECT throws_ok(
  $$SELECT public.record_stock_movement('e0000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'adjusted', 2, 'in')$$,
  '22023', 'adjustment_reason_required', 'an adjustment without reason is refused'
);
SELECT is(
  (SELECT resulting_quantity FROM public.record_stock_movement('e0000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'adjusted', 2, 'in', NULL, NULL, 'cycle count')),
  13, 'adjustment in: 11 + 2 = 13'
);
SELECT is(
  (SELECT resulting_quantity FROM public.record_stock_movement('e0000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'adjusted', 3, 'out', NULL, NULL, 'damaged')),
  10, 'adjustment out: 13 - 3 = 10'
);

-- ─── T6. Negative stock is refused, with no partial write ────────────────────
SELECT throws_ok(
  $$SELECT public.record_stock_movement('e0000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'shipped', 11)$$,
  '23514', 'insufficient_stock', 'a shipment above the stock is refused'
);
RESET ROLE;
SELECT is((SELECT quantity_on_hand FROM public.items WHERE id = 'f2000000-0000-4000-8000-000000000001'), 10, 'refused shipment: stock unchanged');
-- Opening stock (20261026110000) + received + shipped + 2 adjustments.
SELECT is((SELECT count(*)::int FROM public.stock_movements WHERE item_id = 'f2000000-0000-4000-8000-000000000001'), 5, 'refused shipment: no movement row');

-- ─── T7. Authorization and organization isolation ────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT public.record_stock_movement('e0000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'received', 1)$$,
  '42501', 'forbidden_not_org_manager', 'a requestor cannot record movements'
);
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT public.record_stock_movement('e0000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'shipped', 1)$$,
  '42501', 'forbidden_not_org_manager', 'an admin of another organization cannot act on org1'
);
SELECT throws_ok(
  $$SELECT public.record_stock_movement('e0000000-0000-4000-8000-000000000002', 'f2000000-0000-4000-8000-000000000001', 'shipped', 1)$$,
  'P0002', 'item_not_found', 'an org1 item cannot be moved through org2'
);
RESET ROLE;

SET LOCAL ROLE anon;
SELECT throws_ok(
  $$SELECT public.record_stock_movement('e0000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'received', 1)$$,
  '42501', NULL, 'anon cannot call the RPC'
);
RESET ROLE;

-- ─── T8. Parameter validation ────────────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT public.record_stock_movement('e0000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'received', 0)$$,
  '22023', 'invalid_quantity', 'a zero quantity is refused'
);
SELECT throws_ok(
  $$SELECT public.record_stock_movement('e0000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'received', -5)$$,
  '22023', 'invalid_quantity', 'a negative quantity is refused'
);
SELECT throws_ok(
  $$SELECT public.record_stock_movement('e0000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'stolen', 1)$$,
  '22023', 'invalid_movement_type', 'an unknown movement type is refused'
);
SELECT throws_ok(
  $$SELECT public.record_stock_movement('e0000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'received', 1, 'out')$$,
  '22023', 'invalid_direction', 'a receipt cannot be recorded as outgoing'
);

-- ─── T9. Transfers ───────────────────────────────────────────────────────────
SELECT throws_ok(
  $$SELECT public.record_stock_movement('e0000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'transferred', 4, NULL, 'f1000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-000000000001')$$,
  '22023', 'transfer_source_mismatch', 'a transfer must start from the item location'
);
SELECT throws_ok(
  $$SELECT public.record_stock_movement('e0000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'transferred', 4, NULL, 'f1000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000003')$$,
  'P0002', 'location_not_found', 'a transfer cannot target a location of another organization'
);
SELECT lives_ok(
  $$SELECT public.record_stock_movement('e0000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'transferred', 4, NULL, 'f1000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000002')$$,
  'a valid transfer is recorded'
);
RESET ROLE;
SELECT is(
  (SELECT quantity_on_hand || '/' || location_id FROM public.items WHERE id = 'f2000000-0000-4000-8000-000000000001'),
  '10/f1000000-0000-4000-8000-000000000002', 'transfer: total unchanged, item moved to the destination'
);

-- ─── T10. No stock change outside the RPC ────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$UPDATE public.items SET quantity_on_hand = 999 WHERE id = 'f2000000-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'a generic item update cannot change the quantity'
);
SELECT lives_ok(
  $$UPDATE public.items SET name = 'Org1 Bolt XL' WHERE id = 'f2000000-0000-4000-8000-000000000001'$$,
  'a generic item update of other columns still works'
);
SELECT throws_ok(
  $$INSERT INTO public.stock_movements (organization_id, item_id, quantity, direction, movement_type, resulting_quantity)
    VALUES ('e0000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 100, 'in', 'received', 100)$$,
  '42501', NULL, 'a movement cannot be inserted without the RPC'
);
RESET ROLE;

-- ─── T11. Atomicity: a failure after the stock update rolls everything back ──
CREATE FUNCTION public.test_fail_movement_insert() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  RAISE EXCEPTION 'forced_failure_after_stock_update';
END;
$f$;
CREATE TRIGGER test_fail_movement_insert BEFORE INSERT ON public.stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.test_fail_movement_insert();

SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT public.record_stock_movement('e0000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'shipped', 3)$$,
  'P0001', 'forced_failure_after_stock_update', 'a failure while inserting the movement aborts the call'
);
RESET ROLE;
SELECT is((SELECT quantity_on_hand FROM public.items WHERE id = 'f2000000-0000-4000-8000-000000000001'), 10, 'failed call: the stock update was rolled back');

DROP TRIGGER test_fail_movement_insert ON public.stock_movements;
DROP FUNCTION public.test_fail_movement_insert();

SELECT * FROM finish();
ROLLBACK;
