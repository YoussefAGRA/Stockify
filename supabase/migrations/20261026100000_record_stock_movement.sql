-- ============================================================================
-- Migration: 20261026100000_record_stock_movement.sql
-- Purpose:   Phase 3D-3. Every stock change goes through one transactional RPC.
--
--   1. record_stock_movement(...): checks the caller (admin or manager of the
--      organization), locks the item row, computes the new quantity on the
--      server, refuses negative stock, then updates items.quantity_on_hand and
--      inserts the stock_movements row in the same transaction.
--   2. Direct writes are closed: authenticated can no longer INSERT, UPDATE or
--      DELETE stock_movements, and a trigger refuses direct changes of
--      items.quantity_on_hand by the API roles. Item creation (opening
--      quantity) and every other item column stay as before.
--   3. Sign constraints, added NOT VALID so existing rows are not checked but
--      every new or updated row is: quantity_on_hand >= 0, movement quantity > 0,
--      resulting_quantity >= 0.
--
-- Model (unchanged): quantity is a positive magnitude, direction gives the sign.
--   received -> in · shipped -> out · adjusted -> in or out (reason required)
--   transferred -> stock total unchanged, the item moves from its current
--   location to the destination (stock is not tracked per location).
--
-- No policy, table or data is removed.
--
-- Rollback:
--   DROP FUNCTION public.record_stock_movement(uuid, uuid, text, integer, text, uuid, uuid, text);
--   GRANT INSERT, UPDATE, DELETE ON public.stock_movements TO authenticated;
--   DROP TRIGGER trg_items_quantity_via_movement ON public.items;
--   DROP FUNCTION public.prevent_direct_quantity_change();
--   ALTER TABLE public.items DROP CONSTRAINT items_quantity_on_hand_nonnegative;
--   ALTER TABLE public.stock_movements DROP CONSTRAINT stock_movements_quantity_positive,
--     DROP CONSTRAINT stock_movements_resulting_quantity_nonnegative;
-- ============================================================================

-- ─── 1. Sign constraints ─────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'items_quantity_on_hand_nonnegative') THEN
    ALTER TABLE public.items
      ADD CONSTRAINT items_quantity_on_hand_nonnegative CHECK (quantity_on_hand >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_movements_quantity_positive') THEN
    ALTER TABLE public.stock_movements
      ADD CONSTRAINT stock_movements_quantity_positive CHECK (quantity > 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_movements_resulting_quantity_nonnegative') THEN
    ALTER TABLE public.stock_movements
      ADD CONSTRAINT stock_movements_resulting_quantity_nonnegative CHECK (resulting_quantity >= 0) NOT VALID;
  END IF;
END $$;

-- ─── 2. Close direct stock writes ────────────────────────────────────────────
REVOKE INSERT, UPDATE, DELETE ON TABLE public.stock_movements FROM anon, authenticated;

-- The UPDATE privilege on items is kept (generic edits of every other column);
-- a trigger refuses quantity changes made directly by the API roles. Inside
-- record_stock_movement (SECURITY DEFINER) current_user is the function owner,
-- so the RPC can still update the quantity; clients cannot change current_user.
CREATE OR REPLACE FUNCTION public.prevent_direct_quantity_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.quantity_on_hand IS DISTINCT FROM OLD.quantity_on_hand
     AND current_user IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'quantity_change_requires_movement: use record_stock_movement'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_direct_quantity_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_items_quantity_via_movement ON public.items;
CREATE TRIGGER trg_items_quantity_via_movement
  BEFORE UPDATE OF quantity_on_hand ON public.items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_direct_quantity_change();

-- ─── 3. Transactional movement RPC ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.record_stock_movement(
  p_organization_id  uuid,
  p_item_id          uuid,
  p_movement_type    text,
  p_quantity         integer,
  p_direction        text DEFAULT NULL,
  p_from_location_id uuid DEFAULT NULL,
  p_to_location_id   uuid DEFAULT NULL,
  p_reference_note   text DEFAULT NULL
)
RETURNS public.stock_movements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id   uuid;
  v_item      public.items;
  v_direction text;
  v_note      text;
  v_new_qty   integer;
  v_movement  public.stock_movements;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'unauthenticated' USING ERRCODE = '42501';
  END IF;

  IF p_organization_id IS NULL OR p_item_id IS NULL THEN
    RAISE EXCEPTION 'invalid_movement' USING ERRCODE = '22023';
  END IF;

  IF NOT public.has_org_role(
    v_user_id, p_organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role]
  ) THEN
    RAISE EXCEPTION 'forbidden_not_org_manager' USING ERRCODE = '42501';
  END IF;

  IF p_movement_type IS NULL
     OR p_movement_type NOT IN ('received', 'shipped', 'adjusted', 'transferred') THEN
    RAISE EXCEPTION 'invalid_movement_type' USING ERRCODE = '22023';
  END IF;

  IF p_quantity IS NULL OR p_quantity <= 0 OR p_quantity > 1000000 THEN
    RAISE EXCEPTION 'invalid_quantity' USING ERRCODE = '22023';
  END IF;

  v_direction := CASE p_movement_type
    WHEN 'received'    THEN 'in'
    WHEN 'shipped'     THEN 'out'
    WHEN 'transferred' THEN 'out'
    ELSE p_direction
  END;
  IF v_direction IS NULL OR v_direction NOT IN ('in', 'out')
     OR (p_direction IS NOT NULL AND p_direction <> v_direction) THEN
    RAISE EXCEPTION 'invalid_direction' USING ERRCODE = '22023';
  END IF;

  v_note := nullif(trim(coalesce(p_reference_note, '')), '');
  IF v_note IS NOT NULL AND char_length(v_note) > 500 THEN
    RAISE EXCEPTION 'invalid_reference_note' USING ERRCODE = '22023';
  END IF;
  IF p_movement_type = 'adjusted' AND v_note IS NULL THEN
    RAISE EXCEPTION 'adjustment_reason_required' USING ERRCODE = '22023';
  END IF;

  -- Locations, when given, must belong to the same organization.
  IF p_from_location_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.locations l
    WHERE l.id = p_from_location_id AND l.organization_id = p_organization_id
  ) THEN
    RAISE EXCEPTION 'location_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF p_to_location_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.locations l
    WHERE l.id = p_to_location_id AND l.organization_id = p_organization_id
  ) THEN
    RAISE EXCEPTION 'location_not_found' USING ERRCODE = 'P0002';
  END IF;

  -- Serializes concurrent movements on the same item: no lost update.
  SELECT * INTO v_item
  FROM public.items i
  WHERE i.id = p_item_id AND i.organization_id = p_organization_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'item_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF p_movement_type = 'transferred' THEN
    IF p_from_location_id IS NULL OR p_to_location_id IS NULL
       OR p_from_location_id = p_to_location_id THEN
      RAISE EXCEPTION 'invalid_transfer_locations' USING ERRCODE = '22023';
    END IF;
    IF v_item.location_id IS DISTINCT FROM p_from_location_id THEN
      RAISE EXCEPTION 'transfer_source_mismatch' USING ERRCODE = '22023';
    END IF;
    IF p_quantity > v_item.quantity_on_hand THEN
      RAISE EXCEPTION 'insufficient_stock' USING ERRCODE = '23514';
    END IF;
    v_new_qty := v_item.quantity_on_hand;
  ELSIF v_direction = 'in' THEN
    v_new_qty := v_item.quantity_on_hand + p_quantity;
  ELSE
    v_new_qty := v_item.quantity_on_hand - p_quantity;
    IF v_new_qty < 0 THEN
      RAISE EXCEPTION 'insufficient_stock' USING ERRCODE = '23514';
    END IF;
  END IF;

  UPDATE public.items
  SET quantity_on_hand = v_new_qty,
      location_id = CASE WHEN p_movement_type = 'transferred' THEN p_to_location_id ELSE location_id END
  WHERE id = v_item.id;

  INSERT INTO public.stock_movements (
    organization_id, item_id, quantity, direction, movement_type, reference_note,
    performed_by, from_location_id, to_location_id, resulting_quantity
  )
  VALUES (
    p_organization_id, v_item.id, p_quantity, v_direction, p_movement_type, v_note,
    v_user_id, p_from_location_id, p_to_location_id, v_new_qty
  )
  RETURNING * INTO v_movement;

  RETURN v_movement;
END;
$$;

REVOKE ALL ON FUNCTION public.record_stock_movement(uuid, uuid, text, integer, text, uuid, uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_stock_movement(uuid, uuid, text, integer, text, uuid, uuid, text)
  TO authenticated;
