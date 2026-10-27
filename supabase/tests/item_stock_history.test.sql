-- pgTAP tests for 20261026110000_protect_item_stock_history.sql.
-- Run locally with: npx supabase test db
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(25);

-- ─── Fixtures (as postgres) ──────────────────────────────────────────────────
-- A: admin org1 · M: manager org1 · R: requestor org1 · D: admin org2
INSERT INTO auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
VALUES
  ('91000000-0000-4000-8000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@hist.test', now(), '{}', now(), now()),
  ('91000000-0000-4000-8000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'manager@hist.test', now(), '{}', now(), now()),
  ('91000000-0000-4000-8000-00000000000c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'requestor@hist.test', now(), '{}', now(), now()),
  ('91000000-0000-4000-8000-00000000000d', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'outsider@hist.test', now(), '{}', now(), now());

INSERT INTO public.organizations (id, name, slug, created_by) VALUES
  ('92000000-0000-4000-8000-000000000001', 'Hist Org One', 'hist-org-one', '91000000-0000-4000-8000-00000000000a'),
  ('92000000-0000-4000-8000-000000000002', 'Hist Org Two', 'hist-org-two', '91000000-0000-4000-8000-00000000000d');

INSERT INTO public.organization_members (organization_id, user_id, role, status) VALUES
  ('92000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-00000000000a', 'admin', 'active'),
  ('92000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-00000000000b', 'manager', 'active'),
  ('92000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-00000000000c', 'requestor', 'active'),
  ('92000000-0000-4000-8000-000000000002', '91000000-0000-4000-8000-00000000000d', 'admin', 'active');

-- One item with history (opening stock recorded by the trigger), two without.
INSERT INTO public.items (id, organization_id, name, sku, quantity_on_hand) VALUES
  ('93000000-0000-4000-8000-000000000001', '92000000-0000-4000-8000-000000000001', 'With history', 'HIST-1', 10),
  ('93000000-0000-4000-8000-000000000002', '92000000-0000-4000-8000-000000000001', 'Empty A', 'HIST-2', 0),
  ('93000000-0000-4000-8000-000000000003', '92000000-0000-4000-8000-000000000001', 'Empty B', 'HIST-3', 0);

-- ─── T1. Foreign key no longer cascades ──────────────────────────────────────
SELECT is(
  (SELECT confdeltype::text FROM pg_constraint WHERE conname = 'stock_movements_org_item_fkey'),
  'a', 'stock_movements_org_item_fkey is ON DELETE NO ACTION'
);

-- ─── T2. An item with movements cannot be deleted; its history stays ─────────
SELECT set_config('request.jwt.claims', '{"sub":"91000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$DELETE FROM public.items WHERE id = '93000000-0000-4000-8000-000000000001'$$,
  '23503', NULL, 'a manager cannot delete an item that has movements'
);
RESET ROLE;
SELECT ok(EXISTS (SELECT 1 FROM public.items WHERE id = '93000000-0000-4000-8000-000000000001'), 'the item is still there');
SELECT is((SELECT count(*)::int FROM public.stock_movements WHERE item_id = '93000000-0000-4000-8000-000000000001'), 1, 'its movements are still there');

-- ─── T3. Delete + re-create with the same id cannot change the stock ─────────
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $q$DO $b$ BEGIN
      DELETE FROM public.items WHERE id = '93000000-0000-4000-8000-000000000001';
      INSERT INTO public.items (id, organization_id, name, sku, quantity_on_hand)
      VALUES ('93000000-0000-4000-8000-000000000001', '92000000-0000-4000-8000-000000000001', 'With history', 'HIST-1', 500);
    END $b$$q$,
  '23503', NULL, 'delete-then-recreate is refused at the delete'
);
RESET ROLE;
SELECT is((SELECT quantity_on_hand FROM public.items WHERE id = '93000000-0000-4000-8000-000000000001'), 10, 'the stock is unchanged');

-- ─── T4. Items without movements follow the existing delete policy ───────────
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$DELETE FROM public.items WHERE id = '93000000-0000-4000-8000-000000000002'$$,
  'a manager deletes an item without movements'
);
RESET ROLE;
SELECT ok(NOT EXISTS (SELECT 1 FROM public.items WHERE id = '93000000-0000-4000-8000-000000000002'), 'the item without movements is gone');

SELECT set_config('request.jwt.claims', '{"sub":"91000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
DELETE FROM public.items WHERE id = '93000000-0000-4000-8000-000000000003';
RESET ROLE;
SELECT ok(EXISTS (SELECT 1 FROM public.items WHERE id = '93000000-0000-4000-8000-000000000003'), 'a requestor still cannot delete items (RLS unchanged)');

-- ─── T5. Opening stock is recorded once, by the authenticated caller ─────────
SELECT set_config('request.jwt.claims', '{"sub":"91000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$INSERT INTO public.items (id, organization_id, name, sku, quantity_on_hand)
    VALUES ('93000000-0000-4000-8000-000000000004', '92000000-0000-4000-8000-000000000001', 'Opened', 'HIST-4', 7)$$,
  'a manager creates an item with an opening stock of 7'
);
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.stock_movements WHERE item_id = '93000000-0000-4000-8000-000000000004'), 1, 'exactly one opening movement');
SELECT is(
  (SELECT movement_type || '/' || direction || '/' || quantity || '/' || resulting_quantity || '/' || reference_note || '/'
          || (performed_by = '91000000-0000-4000-8000-00000000000b') || '/' || (organization_id = '92000000-0000-4000-8000-000000000001')
   FROM public.stock_movements WHERE item_id = '93000000-0000-4000-8000-000000000004'),
  'adjusted/in/7/7/Opening stock/true/true',
  'the opening movement matches the stock, the caller and the organization'
);

-- ─── T6. Zero opening stock records nothing ──────────────────────────────────
SET LOCAL ROLE authenticated;
INSERT INTO public.items (id, organization_id, name, sku, quantity_on_hand)
VALUES ('93000000-0000-4000-8000-000000000005', '92000000-0000-4000-8000-000000000001', 'Zero', 'HIST-5', 0);
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.stock_movements WHERE item_id = '93000000-0000-4000-8000-000000000005'), 0, 'no movement for a zero opening stock');

-- ─── T7. Item creation is atomic with its opening movement ───────────────────
CREATE FUNCTION public.test_fail_opening_movement() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  RAISE EXCEPTION 'forced_opening_movement_failure';
END;
$f$;
CREATE TRIGGER test_fail_opening_movement BEFORE INSERT ON public.stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.test_fail_opening_movement();

SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$INSERT INTO public.items (id, organization_id, name, sku, quantity_on_hand)
    VALUES ('93000000-0000-4000-8000-000000000006', '92000000-0000-4000-8000-000000000001', 'Atomic', 'HIST-6', 3)$$,
  'P0001', 'forced_opening_movement_failure', 'the item insert fails when its opening movement cannot be written'
);
RESET ROLE;
SELECT ok(NOT EXISTS (SELECT 1 FROM public.items WHERE id = '93000000-0000-4000-8000-000000000006'), 'no item was created without its movement');

DROP TRIGGER test_fail_opening_movement ON public.stock_movements;
DROP FUNCTION public.test_fail_opening_movement();

-- ─── T8. Unauthorized users cannot use item creation ─────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"91000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$INSERT INTO public.items (id, organization_id, name, sku, quantity_on_hand)
    VALUES ('93000000-0000-4000-8000-000000000007', '92000000-0000-4000-8000-000000000001', 'Nope', 'HIST-7', 5)$$,
  '42501', NULL, 'a requestor cannot create an item with stock'
);
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.stock_movements WHERE item_id = '93000000-0000-4000-8000-000000000007'), 0, 'no movement from a refused creation');

SELECT set_config('request.jwt.claims', '{"sub":"91000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$INSERT INTO public.items (id, organization_id, name, sku, quantity_on_hand)
    VALUES ('93000000-0000-4000-8000-000000000008', '92000000-0000-4000-8000-000000000001', 'Cross', 'HIST-8', 5)$$,
  '42501', NULL, 'an admin of another organization cannot create items in org1'
);
RESET ROLE;

-- ─── T9. Opening stock follows the movement limit ────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"91000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$INSERT INTO public.items (id, organization_id, name, sku, quantity_on_hand)
    VALUES ('93000000-0000-4000-8000-000000000009', '92000000-0000-4000-8000-000000000001', 'Huge', 'HIST-9', 1000001)$$,
  '22023', 'invalid_quantity', 'an opening stock above 1,000,000 is refused'
);

-- ─── T10. Existing protections are still active ──────────────────────────────
SELECT throws_ok(
  $$UPDATE public.items SET quantity_on_hand = 999 WHERE id = '93000000-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'a direct quantity update is still refused'
);
SELECT is(
  (SELECT resulting_quantity FROM public.record_stock_movement('92000000-0000-4000-8000-000000000001', '93000000-0000-4000-8000-000000000001', 'shipped', 2)),
  8, 'record_stock_movement still works on an item with opening stock (10 - 2 = 8)'
);

-- ─── T11. Repeated creation does not duplicate the opening movement ──────────
SELECT throws_ok(
  $$INSERT INTO public.items (id, organization_id, name, sku, quantity_on_hand)
    VALUES ('93000000-0000-4000-8000-000000000004', '92000000-0000-4000-8000-000000000001', 'Opened', 'HIST-4', 7)$$,
  '23505', NULL, 'a repeated creation of the same item is refused'
);
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.stock_movements WHERE item_id = '93000000-0000-4000-8000-000000000004'), 1, 'still exactly one opening movement');

-- ─── T12. Deleting a whole organization still cascades ───────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"91000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$DELETE FROM public.organizations WHERE id = '92000000-0000-4000-8000-000000000001'$$,
  'an admin can still delete an organization whose items have movements'
);
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.stock_movements WHERE organization_id = '92000000-0000-4000-8000-000000000001'), 0, 'the organization movements went with it');

SELECT * FROM finish();
ROLLBACK;
