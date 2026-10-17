-- ============================================================================
-- Migration: 20260524000000_initial_schema_baseline.sql
-- Purpose:   Idempotent baseline migration consolidating the foundational
--            schema originally defined in docs/migrations/00001..00011
--            (initial commit 9c30dc16 on 2026-05-24).
--
-- Why this file exists:
--   - supabase/migrations/ previously started at 20260731, assuming tables
--     from docs/migrations/00001..00010 had already been created manually.
--   - On a virgin database, 20260805 and 20260806100900 failed immediately
--     because public.profiles, public.user_roles, and public.categories did
--     not exist in supabase/migrations/.
--   - Every statement below is strictly idempotent (IF NOT EXISTS / DO blocks /
--     DROP IF EXISTS before CREATE) so it is safe both on a virgin database
--     and on an environment where 00001..00010 were previously applied.
-- ============================================================================

-- ─── 00001: Enum & Reusable Trigger Function ───────────────────────────────
DO $$
BEGIN
  CREATE TYPE public.app_role AS ENUM ('admin', 'manager', 'requestor');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ─── 00001: Profiles ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.profiles (
  id         uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name  text,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS profiles_updated_at ON public.profiles;
CREATE TRIGGER profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    COALESCE(NEW.raw_user_meta_data ->> 'avatar_url', '')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ─── 00001: User Roles ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.user_roles (
  id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role    public.app_role NOT NULL,
  UNIQUE (user_id, role)
);

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
  )
$$;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own profile" ON public.profiles;
CREATE POLICY "Users can read own profile"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid());

DROP POLICY IF EXISTS "Admins can read all profiles" ON public.profiles;
CREATE POLICY "Admins can read all profiles"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read roles" ON public.user_roles;
CREATE POLICY "Authenticated can read roles"
  ON public.user_roles FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins can insert roles" ON public.user_roles;
CREATE POLICY "Admins can insert roles"
  ON public.user_roles FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins can update roles" ON public.user_roles;
CREATE POLICY "Admins can update roles"
  ON public.user_roles FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins can delete roles" ON public.user_roles;
CREATE POLICY "Admins can delete roles"
  ON public.user_roles FOR DELETE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- ─── 00002: Categories ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.categories (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  parent_id   uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  description text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_categories_parent_id ON public.categories(parent_id);

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read categories" ON public.categories;
CREATE POLICY "Authenticated can read categories"
  ON public.categories FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins can insert categories" ON public.categories;
CREATE POLICY "Admins can insert categories"
  ON public.categories FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins can update categories" ON public.categories;
CREATE POLICY "Admins can update categories"
  ON public.categories FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins can delete categories" ON public.categories;
CREATE POLICY "Admins can delete categories"
  ON public.categories FOR DELETE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- ─── 00003: Suppliers ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.suppliers (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name           text NOT NULL,
  contact_person text,
  email          text,
  phone          text,
  address        text,
  notes          text,
  payment_terms  text,
  lead_time_days integer,
  min_order_qty  integer,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS suppliers_updated_at ON public.suppliers;
CREATE TRIGGER suppliers_updated_at
  BEFORE UPDATE ON public.suppliers
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_suppliers_name ON public.suppliers(name);

ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read suppliers" ON public.suppliers;
CREATE POLICY "Authenticated can read suppliers"
  ON public.suppliers FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admin and manager can insert suppliers" ON public.suppliers;
CREATE POLICY "Admin and manager can insert suppliers"
  ON public.suppliers FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  );

DROP POLICY IF EXISTS "Admin and manager can update suppliers" ON public.suppliers;
CREATE POLICY "Admin and manager can update suppliers"
  ON public.suppliers FOR UPDATE
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  );

DROP POLICY IF EXISTS "Admin and manager can delete suppliers" ON public.suppliers;
CREATE POLICY "Admin and manager can delete suppliers"
  ON public.suppliers FOR DELETE
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  );

-- ─── 00004: Locations ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.locations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  parent_id   uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  description text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_locations_parent_id ON public.locations(parent_id);

ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read locations" ON public.locations;
CREATE POLICY "Authenticated can read locations"
  ON public.locations FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins can insert locations" ON public.locations;
CREATE POLICY "Admins can insert locations"
  ON public.locations FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins can update locations" ON public.locations;
CREATE POLICY "Admins can update locations"
  ON public.locations FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins can delete locations" ON public.locations;
CREATE POLICY "Admins can delete locations"
  ON public.locations FOR DELETE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- ─── 00005: Items ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.items (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                  text NOT NULL,
  description           text,
  image_url             text,
  sku                   text UNIQUE NOT NULL,
  barcode               text,
  category_id           uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  tags                  text[] DEFAULT '{}',
  unit_of_measure       text DEFAULT 'each',
  quantity_on_hand      integer NOT NULL DEFAULT 0,
  reorder_threshold     integer NOT NULL DEFAULT 10,
  reorder_quantity      integer NOT NULL DEFAULT 20,
  preferred_supplier_id uuid REFERENCES public.suppliers(id) ON DELETE SET NULL,
  cost_per_unit         numeric(10,2),
  sale_price            numeric(10,2),
  location_id           uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  status                text NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active', 'discontinued', 'archived')),
  custom_fields         jsonb NOT NULL DEFAULT '{}',
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS items_updated_at ON public.items;
CREATE TRIGGER items_updated_at
  BEFORE UPDATE ON public.items
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_items_sku ON public.items(sku);
CREATE INDEX IF NOT EXISTS idx_items_barcode ON public.items(barcode) WHERE barcode IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_items_category_id ON public.items(category_id);
CREATE INDEX IF NOT EXISTS idx_items_preferred_supplier_id ON public.items(preferred_supplier_id);
CREATE INDEX IF NOT EXISTS idx_items_location_id ON public.items(location_id);
CREATE INDEX IF NOT EXISTS idx_items_status ON public.items(status);

ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read items" ON public.items;
CREATE POLICY "Authenticated can read items"
  ON public.items FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admin and manager can insert items" ON public.items;
CREATE POLICY "Admin and manager can insert items"
  ON public.items FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  );

DROP POLICY IF EXISTS "Admin and manager can update items" ON public.items;
CREATE POLICY "Admin and manager can update items"
  ON public.items FOR UPDATE
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  );

DROP POLICY IF EXISTS "Admin and manager can delete items" ON public.items;
CREATE POLICY "Admin and manager can delete items"
  ON public.items FOR DELETE
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  );

-- ─── 00006: Stock Movements ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.stock_movements (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id            uuid NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  quantity           integer NOT NULL,
  direction          text NOT NULL CHECK (direction IN ('in', 'out')),
  movement_type      text NOT NULL CHECK (movement_type IN ('received', 'shipped', 'adjusted', 'transferred')),
  reference_note     text,
  performed_by       uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  from_location_id   uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  to_location_id     uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  resulting_quantity integer NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_item_id ON public.stock_movements(item_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_created_at ON public.stock_movements(created_at);
CREATE INDEX IF NOT EXISTS idx_stock_movements_type ON public.stock_movements(movement_type);
CREATE INDEX IF NOT EXISTS idx_stock_movements_performed_by ON public.stock_movements(performed_by);

ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read movements" ON public.stock_movements;
CREATE POLICY "Authenticated can read movements"
  ON public.stock_movements FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admin and manager can insert movements" ON public.stock_movements;
CREATE POLICY "Admin and manager can insert movements"
  ON public.stock_movements FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  );

-- ─── 00007: Purchase Orders & Line Items ───────────────────────────────────
CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id            uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  status                 text NOT NULL DEFAULT 'draft'
                         CHECK (status IN ('draft', 'submitted', 'partial', 'received', 'cancelled')),
  expected_delivery_date date,
  notes                  text,
  created_by             uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS purchase_orders_updated_at ON public.purchase_orders;
CREATE TRIGGER purchase_orders_updated_at
  BEFORE UPDATE ON public.purchase_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_purchase_orders_supplier_id ON public.purchase_orders(supplier_id);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_status ON public.purchase_orders(status);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_created_by ON public.purchase_orders(created_by);

ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read purchase_orders" ON public.purchase_orders;
CREATE POLICY "Authenticated can read purchase_orders"
  ON public.purchase_orders FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admin and manager can insert purchase_orders" ON public.purchase_orders;
CREATE POLICY "Admin and manager can insert purchase_orders"
  ON public.purchase_orders FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  );

DROP POLICY IF EXISTS "Admin and manager can update purchase_orders" ON public.purchase_orders;
CREATE POLICY "Admin and manager can update purchase_orders"
  ON public.purchase_orders FOR UPDATE
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  );

DROP POLICY IF EXISTS "Admin and manager can delete purchase_orders" ON public.purchase_orders;
CREATE POLICY "Admin and manager can delete purchase_orders"
  ON public.purchase_orders FOR DELETE
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  );

CREATE TABLE IF NOT EXISTS public.purchase_order_items (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  item_id           uuid NOT NULL REFERENCES public.items(id) ON DELETE RESTRICT,
  quantity_ordered  integer NOT NULL,
  quantity_received integer NOT NULL DEFAULT 0,
  unit_cost         numeric(10,2)
);

CREATE INDEX IF NOT EXISTS idx_po_items_purchase_order_id ON public.purchase_order_items(purchase_order_id);
CREATE INDEX IF NOT EXISTS idx_po_items_item_id ON public.purchase_order_items(item_id);

ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read purchase_order_items" ON public.purchase_order_items;
CREATE POLICY "Authenticated can read purchase_order_items"
  ON public.purchase_order_items FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admin and manager can insert purchase_order_items" ON public.purchase_order_items;
CREATE POLICY "Admin and manager can insert purchase_order_items"
  ON public.purchase_order_items FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  );

DROP POLICY IF EXISTS "Admin and manager can update purchase_order_items" ON public.purchase_order_items;
CREATE POLICY "Admin and manager can update purchase_order_items"
  ON public.purchase_order_items FOR UPDATE
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  );

DROP POLICY IF EXISTS "Admin and manager can delete purchase_order_items" ON public.purchase_order_items;
CREATE POLICY "Admin and manager can delete purchase_order_items"
  ON public.purchase_order_items FOR DELETE
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  );

-- ─── 00008: Inventory Requests & Request Items ─────────────────────────────
CREATE TABLE IF NOT EXISTS public.inventory_requests (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requested_by      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status            text NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'approved', 'fulfilled', 'declined')),
  reason            text,
  project_reference text,
  reviewed_by       uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at       timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS inventory_requests_updated_at ON public.inventory_requests;
CREATE TRIGGER inventory_requests_updated_at
  BEFORE UPDATE ON public.inventory_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_inventory_requests_requested_by ON public.inventory_requests(requested_by);
CREATE INDEX IF NOT EXISTS idx_inventory_requests_status ON public.inventory_requests(status);

ALTER TABLE public.inventory_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own requests" ON public.inventory_requests;
CREATE POLICY "Users can read own requests"
  ON public.inventory_requests FOR SELECT
  TO authenticated
  USING (
    requested_by = auth.uid()
    OR public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  );

DROP POLICY IF EXISTS "Authenticated can insert requests" ON public.inventory_requests;
CREATE POLICY "Authenticated can insert requests"
  ON public.inventory_requests FOR INSERT
  TO authenticated
  WITH CHECK (requested_by = auth.uid());

DROP POLICY IF EXISTS "Admin and manager can update requests" ON public.inventory_requests;
CREATE POLICY "Admin and manager can update requests"
  ON public.inventory_requests FOR UPDATE
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
  );

CREATE TABLE IF NOT EXISTS public.request_items (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.inventory_requests(id) ON DELETE CASCADE,
  item_id    uuid NOT NULL REFERENCES public.items(id) ON DELETE RESTRICT,
  quantity   integer NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_request_items_request_id ON public.request_items(request_id);
CREATE INDEX IF NOT EXISTS idx_request_items_item_id ON public.request_items(item_id);

ALTER TABLE public.request_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own request items" ON public.request_items;
CREATE POLICY "Users can read own request items"
  ON public.request_items FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.inventory_requests r
      WHERE r.id = request_id
        AND (r.requested_by = auth.uid()
             OR public.has_role(auth.uid(), 'admin')
             OR public.has_role(auth.uid(), 'manager'))
    )
  );

DROP POLICY IF EXISTS "Users can insert own request items" ON public.request_items;
CREATE POLICY "Users can insert own request items"
  ON public.request_items FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.inventory_requests r
      WHERE r.id = request_id
        AND r.requested_by = auth.uid()
    )
  );

-- ─── 00009: Custom Field Definitions ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.custom_field_definitions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  field_type  text NOT NULL CHECK (field_type IN ('text', 'number', 'date', 'boolean', 'select')),
  options     jsonb,
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  is_required boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.custom_field_definitions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read custom_field_definitions" ON public.custom_field_definitions;
CREATE POLICY "Authenticated can read custom_field_definitions"
  ON public.custom_field_definitions FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins can insert custom_field_definitions" ON public.custom_field_definitions;
CREATE POLICY "Admins can insert custom_field_definitions"
  ON public.custom_field_definitions FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins can update custom_field_definitions" ON public.custom_field_definitions;
CREATE POLICY "Admins can update custom_field_definitions"
  ON public.custom_field_definitions FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins can delete custom_field_definitions" ON public.custom_field_definitions;
CREATE POLICY "Admins can delete custom_field_definitions"
  ON public.custom_field_definitions FOR DELETE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- ─── 00010: Notifications ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.notifications (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type            text NOT NULL,
  title           text NOT NULL,
  message         text,
  is_read         boolean NOT NULL DEFAULT false,
  reference_id    uuid,
  reference_type  text,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON public.notifications(user_id, is_read);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own notifications" ON public.notifications;
CREATE POLICY "Users can read own notifications"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can update own notifications" ON public.notifications;
CREATE POLICY "Users can update own notifications"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
