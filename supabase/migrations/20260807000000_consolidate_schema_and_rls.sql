-- ============================================================================
-- Migration: 20260807000000_consolidate_schema_and_rls.sql
-- Purpose:   Incremental, non-destructive consolidation migration resolving
--            schema, trigger, function, constraint, index, and RLS anomalies
--            identified during Phase 1 audit.
--
-- Fixes applied:
--   1. Remove legacy duplicate RLS policies on public.categories left behind
--      because 20260806100900 dropped different policy names than 00002 created.
--   2. Harden search_path = '' and execution privileges on:
--        - public.update_updated_at_column()
--        - public.handle_new_user() + ensure trigger on_auth_user_created exists
--        - public.has_role(uuid, public.app_role)
--        - public.has_role(text[])
--   3. Align public.inventory_requests status CHECK constraint with the 6
--      valid domain statuses ('pending', 'approved', 'partially_fulfilled',
--      'fulfilled', 'declined', 'cancelled').
--   4. Add missing foreign-key indexes on custom_field_definitions,
--      stock_movements, and inventory_requests.
--   5. Add missing RLS policies on public.request_items (UPDATE/DELETE for
--      admin/manager), public.inventory_requests (DELETE for admin), and
--      public.notifications (INSERT/DELETE).
-- ============================================================================

-- ─── 1. Clean up duplicate RLS policies on public.categories ───────────────
-- 00002_categories.sql created policies named "Authenticated can read categories"
-- and "Admins can insert/update/delete categories", which were not dropped by
-- 20260806100900_categories_rls_and_unique.sql.
DROP POLICY IF EXISTS "Authenticated can read categories" ON public.categories;
DROP POLICY IF EXISTS "Admins can insert categories" ON public.categories;
DROP POLICY IF EXISTS "Admins can update categories" ON public.categories;
DROP POLICY IF EXISTS "Admins can delete categories" ON public.categories;

-- ─── 2. Harden functions and ensure auth signup trigger exists ─────────────
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $func$
BEGIN
  INSERT INTO public.profiles (id, full_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    COALESCE(NEW.raw_user_meta_data ->> 'avatar_url', '')
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'requestor'::public.app_role)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
  )
$$;

CREATE OR REPLACE FUNCTION public.has_role(allowed_roles text[])
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  SELECT role::text INTO v_role
  FROM public.user_roles
  WHERE user_id = auth.uid()
  LIMIT 1;

  RETURN COALESCE(v_role = ANY(allowed_roles), false);
END;
$$;

REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.has_role(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_role(text[]) TO authenticated, service_role;

-- ─── 3. Align inventory_requests.status CHECK constraint with domain enum ──
ALTER TABLE public.inventory_requests
  DROP CONSTRAINT IF EXISTS inventory_requests_status_check;

ALTER TABLE public.inventory_requests
  ADD CONSTRAINT inventory_requests_status_check
  CHECK (status IN ('pending', 'approved', 'partially_fulfilled', 'fulfilled', 'declined', 'cancelled'));

-- ─── 4. Add missing foreign-key indexes ────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_custom_field_definitions_category_id
  ON public.custom_field_definitions(category_id);

CREATE INDEX IF NOT EXISTS idx_stock_movements_from_location_id
  ON public.stock_movements(from_location_id);

CREATE INDEX IF NOT EXISTS idx_stock_movements_to_location_id
  ON public.stock_movements(to_location_id);

CREATE INDEX IF NOT EXISTS idx_inventory_requests_reviewed_by
  ON public.inventory_requests(reviewed_by);

-- ─── 5. Complete missing RLS policies ──────────────────────────────────────
DROP POLICY IF EXISTS "Admins can delete requests" ON public.inventory_requests;
CREATE POLICY "Admins can delete requests"
  ON public.inventory_requests FOR DELETE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admin and manager can update request items" ON public.request_items;
CREATE POLICY "Admin and manager can update request items"
  ON public.request_items FOR UPDATE
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  );

DROP POLICY IF EXISTS "Admin and manager can delete request items" ON public.request_items;
CREATE POLICY "Admin and manager can delete request items"
  ON public.request_items FOR DELETE
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  );

DROP POLICY IF EXISTS "Users and managers can insert notifications" ON public.notifications;
CREATE POLICY "Users and managers can insert notifications"
  ON public.notifications FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    OR public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  );

DROP POLICY IF EXISTS "Users can delete own notifications" ON public.notifications;
CREATE POLICY "Users can delete own notifications"
  ON public.notifications FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());
