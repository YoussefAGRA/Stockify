-- ============================================================================
-- Migration: 20261026110000_protect_item_stock_history.sql
-- Purpose:   Close the delete-and-recreate bypass found while reviewing Phase 3D-3.
--
-- Root cause: an admin or manager could delete an item that has stock movements
-- (RLS allows item deletion) and stock_movements_org_item_fkey was ON DELETE
-- CASCADE, so the item's whole history disappeared; re-inserting an item with
-- the same id and any quantity_on_hand then changed the stock without a movement.
--
--   1. stock_movements_org_item_fkey becomes ON DELETE NO ACTION: an item that
--      has movements cannot be deleted, whoever sends the DELETE (API, SQL).
--      NO ACTION rather than RESTRICT: it is checked at the end of the statement,
--      so deleting a whole organization (which cascades to both its items and
--      its movements) keeps working. Items without movements are unaffected.
--      Privileges and RLS policies are unchanged.
--   2. Opening stock is traced: AFTER INSERT on items, a positive
--      quantity_on_hand records one movement (adjusted / in / 'Opening stock',
--      performed_by = auth.uid(), resulting_quantity = the opening quantity) in
--      the same statement as the item insert. Authorization is the existing
--      items INSERT policy (admins and managers of the item's organization),
--      evaluated before the trigger. A zero quantity records nothing; a repeated
--      insert of the same id fails on the primary key, so no duplicate movement.
--      Opening quantities follow the movement limit (at most 1,000,000).
--
-- Existing rows are not modified.
--
-- Rollback:
--   DROP TRIGGER trg_items_opening_stock ON public.items;
--   DROP FUNCTION public.record_opening_stock_movement();
--   ALTER TABLE public.stock_movements DROP CONSTRAINT stock_movements_org_item_fkey,
--     ADD CONSTRAINT stock_movements_org_item_fkey FOREIGN KEY (organization_id, item_id)
--     REFERENCES public.items (organization_id, id) ON DELETE CASCADE;
-- ============================================================================

-- ─── 1. Movements keep their item ────────────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'stock_movements_org_item_fkey'
      AND conrelid = 'public.stock_movements'::regclass
      AND confdeltype <> 'a'
  ) THEN
    ALTER TABLE public.stock_movements DROP CONSTRAINT stock_movements_org_item_fkey;
    ALTER TABLE public.stock_movements
      ADD CONSTRAINT stock_movements_org_item_fkey
      FOREIGN KEY (organization_id, item_id)
      REFERENCES public.items (organization_id, id)
      ON DELETE NO ACTION;
  END IF;
END $$;

-- ─── 2. Opening stock is recorded as a movement ──────────────────────────────
CREATE OR REPLACE FUNCTION public.record_opening_stock_movement()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.quantity_on_hand > 1000000 THEN
    RAISE EXCEPTION 'invalid_quantity' USING ERRCODE = '22023';
  END IF;

  IF NEW.quantity_on_hand > 0 THEN
    INSERT INTO public.stock_movements (
      organization_id, item_id, quantity, direction, movement_type,
      reference_note, performed_by, resulting_quantity
    )
    VALUES (
      NEW.organization_id, NEW.id, NEW.quantity_on_hand, 'in', 'adjusted',
      'Opening stock', auth.uid(), NEW.quantity_on_hand
    );
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.record_opening_stock_movement() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_items_opening_stock ON public.items;
CREATE TRIGGER trg_items_opening_stock
  AFTER INSERT ON public.items
  FOR EACH ROW EXECUTE FUNCTION public.record_opening_stock_movement();
