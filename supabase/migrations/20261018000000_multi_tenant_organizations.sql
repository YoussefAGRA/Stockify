-- ============================================================================
-- Migration: 20261018000000_multi_tenant_organizations.sql
-- Purpose:   Phase 3B Multi-Tenant SQL Foundation:
--              1. Organizations, organization_members, organization_invitations
--                 and profiles.active_organization_id.
--              2. Safe, deterministic backfill of existing data with explicit
--                 ambiguity & orphan blocking (never mixes distinct users' data).
--              3. Referential integrity across tenants via composite UNIQUE
--                 constraints (organization_id, id) and composite foreign keys,
--                 plus tenant-scoped uniqueness for SKUs and category names.
--              4. Immutability trigger on organization_id and concurrency-safe
--                 last-active-admin protection trigger (parent-row FOR UPDATE lock).
--              5. Hardened SECURITY DEFINER membership/role functions and RPCs
--                 (is_org_member, has_org_role, shares_active_org,
--                  create_organization_with_admin, create_organization_invitation,
--                  accept_organization_invitation).
--              6. Full replacement of legacy global RLS policies with strict
--                 organization-scoped RLS policies across all public tables.
-- ============================================================================

-- ─── STEP 1: Multi-Tenant Governance Tables ─────────────────────────────────

CREATE TABLE IF NOT EXISTS public.organizations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  slug        text NOT NULL CHECK (
                char_length(slug) BETWEEN 2 AND 120
                AND slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
              ),
  created_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT organizations_slug_key UNIQUE (slug)
);

CREATE INDEX IF NOT EXISTS idx_organizations_created_by
  ON public.organizations(created_by);

DROP TRIGGER IF EXISTS organizations_updated_at ON public.organizations;
CREATE TRIGGER organizations_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE IF NOT EXISTS public.organization_members (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role            public.app_role NOT NULL DEFAULT 'requestor',
  status          text NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'inactive')),
  invited_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  joined_at       timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT organization_members_org_user_key UNIQUE (organization_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_org_members_user_active
  ON public.organization_members(user_id, status);

CREATE INDEX IF NOT EXISTS idx_org_members_org_role_status
  ON public.organization_members(organization_id, role, status);

DROP TRIGGER IF EXISTS organization_members_updated_at ON public.organization_members;
CREATE TRIGGER organization_members_updated_at
  BEFORE UPDATE ON public.organization_members
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE IF NOT EXISTS public.organization_invitations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email           text NOT NULL CHECK (
                    char_length(trim(email)) >= 5
                    AND position('@' in trim(email)) > 1
                  ),
  role            public.app_role NOT NULL DEFAULT 'requestor',
  token_hash      text NOT NULL CHECK (
                    length(token_hash) = 64
                    AND token_hash ~ '^[0-9a-f]+$'
                  ),
  status          text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  invited_by      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expires_at      timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  accepted_at     timestamptz,
  accepted_by     uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT organization_invitations_token_hash_key UNIQUE (token_hash)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_org_invitations_pending_email
  ON public.organization_invitations (organization_id, lower(trim(email)))
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_org_invitations_org_status
  ON public.organization_invitations(organization_id, status);

CREATE INDEX IF NOT EXISTS idx_org_invitations_expires_at
  ON public.organization_invitations(expires_at);

-- Add active_organization_id to public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS active_organization_id uuid
  REFERENCES public.organizations(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_active_organization_id
  ON public.profiles(active_organization_id);

-- Table-level privilege hardening on new governance tables
REVOKE ALL ON TABLE public.organizations FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON TABLE public.organizations TO authenticated;
GRANT ALL ON TABLE public.organizations TO service_role;

REVOKE ALL ON TABLE public.organization_members FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.organization_members TO authenticated;
GRANT ALL ON TABLE public.organization_members TO service_role;

REVOKE ALL ON TABLE public.organization_invitations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.organization_invitations TO authenticated;
GRANT ALL ON TABLE public.organization_invitations TO service_role;


-- ─── STEP 2: Add organization_id (Nullable Initially) & Safe Backfill ───────

ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE public.locations
  ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE public.items
  ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE public.custom_field_definitions
  ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE public.stock_movements
  ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE public.purchase_orders
  ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE public.purchase_order_items
  ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE public.inventory_requests
  ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE public.request_items
  ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE;

-- Deterministic Backfill & Ambiguity / Orphan Detection
DO $$
DECLARE
  v_unassigned_business_rows bigint := 0;
  v_user_count               bigint := 0;
  v_org_count                bigint := 0;
  v_sole_user_id             uuid;
  v_sole_user_role           public.app_role;
  v_target_org_id            uuid;
  v_mismatch_count           bigint := 0;
BEGIN
  -- 1. Propagate organization_id from already-assigned parent records to child records
  UPDATE public.categories child
  SET organization_id = parent.organization_id
  FROM public.categories parent
  WHERE child.parent_id = parent.id
    AND child.organization_id IS NULL
    AND parent.organization_id IS NOT NULL;

  UPDATE public.locations child
  SET organization_id = parent.organization_id
  FROM public.locations parent
  WHERE child.parent_id = parent.id
    AND child.organization_id IS NULL
    AND parent.organization_id IS NOT NULL;

  UPDATE public.custom_field_definitions cfd
  SET organization_id = cat.organization_id
  FROM public.categories cat
  WHERE cfd.category_id = cat.id
    AND cfd.organization_id IS NULL
    AND cat.organization_id IS NOT NULL;

  UPDATE public.stock_movements sm
  SET organization_id = i.organization_id
  FROM public.items i
  WHERE sm.item_id = i.id
    AND sm.organization_id IS NULL
    AND i.organization_id IS NOT NULL;

  UPDATE public.purchase_order_items poi
  SET organization_id = po.organization_id
  FROM public.purchase_orders po
  WHERE poi.purchase_order_id = po.id
    AND poi.organization_id IS NULL
    AND po.organization_id IS NOT NULL;

  -- 2. Derive organization_id from user-attributed tables when the user belongs to exactly 1 active org
  UPDATE public.notifications n
  SET organization_id = (
    SELECT om.organization_id
    FROM public.organization_members om
    WHERE om.user_id = n.user_id AND om.status = 'active'
  )
  WHERE n.organization_id IS NULL
    AND (
      SELECT count(*)
      FROM public.organization_members om
      WHERE om.user_id = n.user_id AND om.status = 'active'
    ) = 1;

  UPDATE public.inventory_requests r
  SET organization_id = (
    SELECT om.organization_id
    FROM public.organization_members om
    WHERE om.user_id = r.requested_by AND om.status = 'active'
  )
  WHERE r.organization_id IS NULL
    AND (
      SELECT count(*)
      FROM public.organization_members om
      WHERE om.user_id = r.requested_by AND om.status = 'active'
    ) = 1;

  UPDATE public.request_items ri
  SET organization_id = r.organization_id
  FROM public.inventory_requests r
  WHERE ri.request_id = r.id
    AND ri.organization_id IS NULL
    AND r.organization_id IS NOT NULL;

  -- 3. Count remaining business rows that still lack organization_id
  SELECT
    (SELECT count(*) FROM public.categories WHERE organization_id IS NULL) +
    (SELECT count(*) FROM public.suppliers WHERE organization_id IS NULL) +
    (SELECT count(*) FROM public.locations WHERE organization_id IS NULL) +
    (SELECT count(*) FROM public.items WHERE organization_id IS NULL) +
    (SELECT count(*) FROM public.custom_field_definitions WHERE organization_id IS NULL) +
    (SELECT count(*) FROM public.stock_movements WHERE organization_id IS NULL) +
    (SELECT count(*) FROM public.purchase_orders WHERE organization_id IS NULL) +
    (SELECT count(*) FROM public.purchase_order_items WHERE organization_id IS NULL) +
    (SELECT count(*) FROM public.inventory_requests WHERE organization_id IS NULL) +
    (SELECT count(*) FROM public.request_items WHERE organization_id IS NULL) +
    (SELECT count(*) FROM public.notifications WHERE organization_id IS NULL)
  INTO v_unassigned_business_rows;

  IF v_unassigned_business_rows > 0 THEN
    SELECT count(*) INTO v_user_count FROM auth.users;
    SELECT count(*) INTO v_org_count FROM public.organizations;

    -- Deterministic attribution is ONLY safe if:
    --   (a) Exactly 1 organization exists and at most 1 user exists, OR
    --   (b) 0 organizations exist and exactly 1 user exists in auth.users.
    -- If 0 users exist with orphan business rows, or >1 users exist with unattributed
    -- shared rows, we MUST abort rather than arbitrarily mixing multiple users' data.
    IF v_user_count = 1 AND v_org_count <= 1 THEN
      SELECT id INTO v_sole_user_id FROM auth.users LIMIT 1;

      IF v_org_count = 1 THEN
        SELECT id INTO v_target_org_id FROM public.organizations LIMIT 1;
      ELSE
        INSERT INTO public.organizations (name, slug, created_by)
        VALUES ('Default Organization', 'default-organization', v_sole_user_id)
        RETURNING id INTO v_target_org_id;
      END IF;

      SELECT COALESCE(
        (SELECT role FROM public.user_roles WHERE user_id = v_sole_user_id LIMIT 1),
        'admin'::public.app_role
      ) INTO v_sole_user_role;

      -- Ensure the sole owner is an active admin of their bootstrap organization
      INSERT INTO public.organization_members (organization_id, user_id, role, status)
      VALUES (v_target_org_id, v_sole_user_id, 'admin'::public.app_role, 'active')
      ON CONFLICT (organization_id, user_id) DO UPDATE
        SET role = 'admin'::public.app_role,
            status = 'active';

      UPDATE public.profiles
      SET active_organization_id = COALESCE(active_organization_id, v_target_org_id)
      WHERE id = v_sole_user_id;

      UPDATE public.categories SET organization_id = v_target_org_id WHERE organization_id IS NULL;
      UPDATE public.suppliers SET organization_id = v_target_org_id WHERE organization_id IS NULL;
      UPDATE public.locations SET organization_id = v_target_org_id WHERE organization_id IS NULL;
      UPDATE public.items SET organization_id = v_target_org_id WHERE organization_id IS NULL;
      UPDATE public.custom_field_definitions SET organization_id = v_target_org_id WHERE organization_id IS NULL;
      UPDATE public.stock_movements SET organization_id = v_target_org_id WHERE organization_id IS NULL;
      UPDATE public.purchase_orders SET organization_id = v_target_org_id WHERE organization_id IS NULL;
      UPDATE public.purchase_order_items SET organization_id = v_target_org_id WHERE organization_id IS NULL;
      UPDATE public.inventory_requests SET organization_id = v_target_org_id WHERE organization_id IS NULL;
      UPDATE public.request_items SET organization_id = v_target_org_id WHERE organization_id IS NULL;
      UPDATE public.notifications SET organization_id = v_target_org_id WHERE organization_id IS NULL;
    ELSE
      RAISE EXCEPTION
        'ambiguous_tenant_backfill: % business rows have NULL organization_id across % users and % organizations. Refusing to arbitrarily merge multi-user or orphan data into a single organization.',
        v_unassigned_business_rows, v_user_count, v_org_count
        USING ERRCODE = '23502';
    END IF;
  END IF;

  -- 4. Verify zero cross-organization foreign key mismatches exist before adding composite FKs
  SELECT
    (SELECT count(*) FROM public.categories c JOIN public.categories p ON c.parent_id = p.id WHERE c.organization_id <> p.organization_id) +
    (SELECT count(*) FROM public.locations l JOIN public.locations p ON l.parent_id = p.id WHERE l.organization_id <> p.organization_id) +
    (SELECT count(*) FROM public.items i JOIN public.categories c ON i.category_id = c.id WHERE i.organization_id <> c.organization_id) +
    (SELECT count(*) FROM public.items i JOIN public.suppliers s ON i.preferred_supplier_id = s.id WHERE i.organization_id <> s.organization_id) +
    (SELECT count(*) FROM public.items i JOIN public.locations l ON i.location_id = l.id WHERE i.organization_id <> l.organization_id) +
    (SELECT count(*) FROM public.custom_field_definitions cfd JOIN public.categories c ON cfd.category_id = c.id WHERE cfd.organization_id <> c.organization_id) +
    (SELECT count(*) FROM public.stock_movements sm JOIN public.items i ON sm.item_id = i.id WHERE sm.organization_id <> i.organization_id) +
    (SELECT count(*) FROM public.stock_movements sm JOIN public.locations fl ON sm.from_location_id = fl.id WHERE sm.organization_id <> fl.organization_id) +
    (SELECT count(*) FROM public.stock_movements sm JOIN public.locations tl ON sm.to_location_id = tl.id WHERE sm.organization_id <> tl.organization_id) +
    (SELECT count(*) FROM public.purchase_orders po JOIN public.suppliers s ON po.supplier_id = s.id WHERE po.organization_id <> s.organization_id) +
    (SELECT count(*) FROM public.purchase_order_items poi JOIN public.purchase_orders po ON poi.purchase_order_id = po.id WHERE poi.organization_id <> po.organization_id) +
    (SELECT count(*) FROM public.purchase_order_items poi JOIN public.items i ON poi.item_id = i.id WHERE poi.organization_id <> i.organization_id) +
    (SELECT count(*) FROM public.request_items ri JOIN public.inventory_requests r ON ri.request_id = r.id WHERE ri.organization_id <> r.organization_id) +
    (SELECT count(*) FROM public.request_items ri JOIN public.items i ON ri.item_id = i.id WHERE ri.organization_id <> i.organization_id)
  INTO v_mismatch_count;

  IF v_mismatch_count > 0 THEN
    RAISE EXCEPTION
      'cross_tenant_reference_detected: % existing rows reference entities belonging to a different organization_id.',
      v_mismatch_count
      USING ERRCODE = '23503';
  END IF;
END $$;

-- Enforce NOT NULL on organization_id across all 11 tenant-scoped tables
ALTER TABLE public.categories               ALTER COLUMN organization_id SET NOT NULL;
ALTER TABLE public.suppliers                ALTER COLUMN organization_id SET NOT NULL;
ALTER TABLE public.locations                ALTER COLUMN organization_id SET NOT NULL;
ALTER TABLE public.items                    ALTER COLUMN organization_id SET NOT NULL;
ALTER TABLE public.custom_field_definitions ALTER COLUMN organization_id SET NOT NULL;
ALTER TABLE public.stock_movements          ALTER COLUMN organization_id SET NOT NULL;
ALTER TABLE public.purchase_orders          ALTER COLUMN organization_id SET NOT NULL;
ALTER TABLE public.purchase_order_items     ALTER COLUMN organization_id SET NOT NULL;
ALTER TABLE public.inventory_requests       ALTER COLUMN organization_id SET NOT NULL;
ALTER TABLE public.request_items            ALTER COLUMN organization_id SET NOT NULL;
ALTER TABLE public.notifications            ALTER COLUMN organization_id SET NOT NULL;


-- ─── STEP 3: Referential Integrity, Uniqueness & Concurrency-Safe Guards ────

-- 3.1 Composite UNIQUE (organization_id, id) constraints on parent tables
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'categories_org_id_id_key') THEN
    ALTER TABLE public.categories ADD CONSTRAINT categories_org_id_id_key UNIQUE (organization_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'suppliers_org_id_id_key') THEN
    ALTER TABLE public.suppliers ADD CONSTRAINT suppliers_org_id_id_key UNIQUE (organization_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'locations_org_id_id_key') THEN
    ALTER TABLE public.locations ADD CONSTRAINT locations_org_id_id_key UNIQUE (organization_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'items_org_id_id_key') THEN
    ALTER TABLE public.items ADD CONSTRAINT items_org_id_id_key UNIQUE (organization_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_org_id_id_key') THEN
    ALTER TABLE public.purchase_orders ADD CONSTRAINT purchase_orders_org_id_id_key UNIQUE (organization_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_requests_org_id_id_key') THEN
    ALTER TABLE public.inventory_requests ADD CONSTRAINT inventory_requests_org_id_id_key UNIQUE (organization_id, id);
  END IF;
END $$;

-- 3.2 Replace global uniqueness with tenant-scoped uniqueness
ALTER TABLE public.items DROP CONSTRAINT IF EXISTS items_sku_key;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'items_org_sku_key') THEN
    ALTER TABLE public.items ADD CONSTRAINT items_org_sku_key UNIQUE (organization_id, sku);
  END IF;
END $$;

DROP INDEX IF EXISTS public.categories_name_lower_idx;
CREATE UNIQUE INDEX IF NOT EXISTS categories_org_name_lower_idx
  ON public.categories (organization_id, lower(trim(name)));

CREATE UNIQUE INDEX IF NOT EXISTS custom_fields_org_name_lower_idx
  ON public.custom_field_definitions (organization_id, lower(trim(name)));

-- 3.3 Replace single-column cross-table FKs with tenant-enforcing composite FKs
-- Categories self-hierarchy
ALTER TABLE public.categories DROP CONSTRAINT IF EXISTS categories_parent_id_fkey;
ALTER TABLE public.categories DROP CONSTRAINT IF EXISTS categories_org_parent_fkey;
ALTER TABLE public.categories
  ADD CONSTRAINT categories_org_parent_fkey
  FOREIGN KEY (organization_id, parent_id)
  REFERENCES public.categories (organization_id, id)
  ON DELETE SET NULL (parent_id);

-- Locations self-hierarchy
ALTER TABLE public.locations DROP CONSTRAINT IF EXISTS locations_parent_id_fkey;
ALTER TABLE public.locations DROP CONSTRAINT IF EXISTS locations_org_parent_fkey;
ALTER TABLE public.locations
  ADD CONSTRAINT locations_org_parent_fkey
  FOREIGN KEY (organization_id, parent_id)
  REFERENCES public.locations (organization_id, id)
  ON DELETE SET NULL (parent_id);

-- Items -> Categories, Suppliers, Locations
ALTER TABLE public.items DROP CONSTRAINT IF EXISTS items_category_id_fkey;
ALTER TABLE public.items DROP CONSTRAINT IF EXISTS items_org_category_fkey;
ALTER TABLE public.items
  ADD CONSTRAINT items_org_category_fkey
  FOREIGN KEY (organization_id, category_id)
  REFERENCES public.categories (organization_id, id)
  ON DELETE SET NULL (category_id);

ALTER TABLE public.items DROP CONSTRAINT IF EXISTS items_preferred_supplier_id_fkey;
ALTER TABLE public.items DROP CONSTRAINT IF EXISTS items_org_supplier_fkey;
ALTER TABLE public.items
  ADD CONSTRAINT items_org_supplier_fkey
  FOREIGN KEY (organization_id, preferred_supplier_id)
  REFERENCES public.suppliers (organization_id, id)
  ON DELETE SET NULL (preferred_supplier_id);

ALTER TABLE public.items DROP CONSTRAINT IF EXISTS items_location_id_fkey;
ALTER TABLE public.items DROP CONSTRAINT IF EXISTS items_org_location_fkey;
ALTER TABLE public.items
  ADD CONSTRAINT items_org_location_fkey
  FOREIGN KEY (organization_id, location_id)
  REFERENCES public.locations (organization_id, id)
  ON DELETE SET NULL (location_id);

-- Custom Field Definitions -> Categories
ALTER TABLE public.custom_field_definitions DROP CONSTRAINT IF EXISTS custom_field_definitions_category_id_fkey;
ALTER TABLE public.custom_field_definitions DROP CONSTRAINT IF EXISTS custom_fields_org_category_fkey;
ALTER TABLE public.custom_field_definitions
  ADD CONSTRAINT custom_fields_org_category_fkey
  FOREIGN KEY (organization_id, category_id)
  REFERENCES public.categories (organization_id, id)
  ON DELETE SET NULL (category_id);

-- Stock Movements -> Items, From/To Locations
ALTER TABLE public.stock_movements DROP CONSTRAINT IF EXISTS stock_movements_item_id_fkey;
ALTER TABLE public.stock_movements DROP CONSTRAINT IF EXISTS stock_movements_org_item_fkey;
ALTER TABLE public.stock_movements
  ADD CONSTRAINT stock_movements_org_item_fkey
  FOREIGN KEY (organization_id, item_id)
  REFERENCES public.items (organization_id, id)
  ON DELETE CASCADE;

ALTER TABLE public.stock_movements DROP CONSTRAINT IF EXISTS stock_movements_from_location_id_fkey;
ALTER TABLE public.stock_movements DROP CONSTRAINT IF EXISTS stock_movements_org_from_loc_fkey;
ALTER TABLE public.stock_movements
  ADD CONSTRAINT stock_movements_org_from_loc_fkey
  FOREIGN KEY (organization_id, from_location_id)
  REFERENCES public.locations (organization_id, id)
  ON DELETE SET NULL (from_location_id);

ALTER TABLE public.stock_movements DROP CONSTRAINT IF EXISTS stock_movements_to_location_id_fkey;
ALTER TABLE public.stock_movements DROP CONSTRAINT IF EXISTS stock_movements_org_to_loc_fkey;
ALTER TABLE public.stock_movements
  ADD CONSTRAINT stock_movements_org_to_loc_fkey
  FOREIGN KEY (organization_id, to_location_id)
  REFERENCES public.locations (organization_id, id)
  ON DELETE SET NULL (to_location_id);

-- Purchase Orders -> Suppliers
ALTER TABLE public.purchase_orders DROP CONSTRAINT IF EXISTS purchase_orders_supplier_id_fkey;
ALTER TABLE public.purchase_orders DROP CONSTRAINT IF EXISTS purchase_orders_org_supplier_fkey;
ALTER TABLE public.purchase_orders
  ADD CONSTRAINT purchase_orders_org_supplier_fkey
  FOREIGN KEY (organization_id, supplier_id)
  REFERENCES public.suppliers (organization_id, id)
  ON DELETE RESTRICT;

-- Purchase Order Items -> Purchase Orders, Items
ALTER TABLE public.purchase_order_items DROP CONSTRAINT IF EXISTS purchase_order_items_purchase_order_id_fkey;
ALTER TABLE public.purchase_order_items DROP CONSTRAINT IF EXISTS po_items_org_po_fkey;
ALTER TABLE public.purchase_order_items
  ADD CONSTRAINT po_items_org_po_fkey
  FOREIGN KEY (organization_id, purchase_order_id)
  REFERENCES public.purchase_orders (organization_id, id)
  ON DELETE CASCADE;

ALTER TABLE public.purchase_order_items DROP CONSTRAINT IF EXISTS purchase_order_items_item_id_fkey;
ALTER TABLE public.purchase_order_items DROP CONSTRAINT IF EXISTS po_items_org_item_fkey;
ALTER TABLE public.purchase_order_items
  ADD CONSTRAINT po_items_org_item_fkey
  FOREIGN KEY (organization_id, item_id)
  REFERENCES public.items (organization_id, id)
  ON DELETE RESTRICT;

-- Request Items -> Inventory Requests, Items
ALTER TABLE public.request_items DROP CONSTRAINT IF EXISTS request_items_request_id_fkey;
ALTER TABLE public.request_items DROP CONSTRAINT IF EXISTS request_items_org_request_fkey;
ALTER TABLE public.request_items
  ADD CONSTRAINT request_items_org_request_fkey
  FOREIGN KEY (organization_id, request_id)
  REFERENCES public.inventory_requests (organization_id, id)
  ON DELETE CASCADE;

ALTER TABLE public.request_items DROP CONSTRAINT IF EXISTS request_items_item_id_fkey;
ALTER TABLE public.request_items DROP CONSTRAINT IF EXISTS request_items_org_item_fkey;
ALTER TABLE public.request_items
  ADD CONSTRAINT request_items_org_item_fkey
  FOREIGN KEY (organization_id, item_id)
  REFERENCES public.items (organization_id, id)
  ON DELETE RESTRICT;

-- 3.4 Performance indexes prefixed by organization_id
CREATE INDEX IF NOT EXISTS idx_categories_org_id             ON public.categories(organization_id);
CREATE INDEX IF NOT EXISTS idx_suppliers_org_id              ON public.suppliers(organization_id);
CREATE INDEX IF NOT EXISTS idx_locations_org_id              ON public.locations(organization_id);
CREATE INDEX IF NOT EXISTS idx_items_org_status              ON public.items(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_items_org_category            ON public.items(organization_id, category_id);
CREATE INDEX IF NOT EXISTS idx_custom_fields_org_id          ON public.custom_field_definitions(organization_id);
CREATE INDEX IF NOT EXISTS idx_movements_org_created_at      ON public.stock_movements(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_po_org_status                 ON public.purchase_orders(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_poi_org_po                    ON public.purchase_order_items(organization_id, purchase_order_id);
CREATE INDEX IF NOT EXISTS idx_requests_org_status           ON public.inventory_requests(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_request_items_org_request     ON public.request_items(organization_id, request_id);
CREATE INDEX IF NOT EXISTS idx_notifications_org_user_read   ON public.notifications(organization_id, user_id, is_read);

-- 3.5 Immutability trigger: prevent changing organization_id on UPDATE
CREATE OR REPLACE FUNCTION public.prevent_organization_id_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
    RAISE EXCEPTION 'organization_id_immutable: cannot transfer a record to another organization'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_organization_id_change() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_categories_org_immutable ON public.categories;
CREATE TRIGGER trg_categories_org_immutable
  BEFORE UPDATE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.prevent_organization_id_change();

DROP TRIGGER IF EXISTS trg_suppliers_org_immutable ON public.suppliers;
CREATE TRIGGER trg_suppliers_org_immutable
  BEFORE UPDATE ON public.suppliers
  FOR EACH ROW EXECUTE FUNCTION public.prevent_organization_id_change();

DROP TRIGGER IF EXISTS trg_locations_org_immutable ON public.locations;
CREATE TRIGGER trg_locations_org_immutable
  BEFORE UPDATE ON public.locations
  FOR EACH ROW EXECUTE FUNCTION public.prevent_organization_id_change();

DROP TRIGGER IF EXISTS trg_items_org_immutable ON public.items;
CREATE TRIGGER trg_items_org_immutable
  BEFORE UPDATE ON public.items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_organization_id_change();

DROP TRIGGER IF EXISTS trg_custom_fields_org_immutable ON public.custom_field_definitions;
CREATE TRIGGER trg_custom_fields_org_immutable
  BEFORE UPDATE ON public.custom_field_definitions
  FOR EACH ROW EXECUTE FUNCTION public.prevent_organization_id_change();

DROP TRIGGER IF EXISTS trg_stock_movements_org_immutable ON public.stock_movements;
CREATE TRIGGER trg_stock_movements_org_immutable
  BEFORE UPDATE ON public.stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.prevent_organization_id_change();

DROP TRIGGER IF EXISTS trg_purchase_orders_org_immutable ON public.purchase_orders;
CREATE TRIGGER trg_purchase_orders_org_immutable
  BEFORE UPDATE ON public.purchase_orders
  FOR EACH ROW EXECUTE FUNCTION public.prevent_organization_id_change();

DROP TRIGGER IF EXISTS trg_po_items_org_immutable ON public.purchase_order_items;
CREATE TRIGGER trg_po_items_org_immutable
  BEFORE UPDATE ON public.purchase_order_items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_organization_id_change();

DROP TRIGGER IF EXISTS trg_inventory_requests_org_immutable ON public.inventory_requests;
CREATE TRIGGER trg_inventory_requests_org_immutable
  BEFORE UPDATE ON public.inventory_requests
  FOR EACH ROW EXECUTE FUNCTION public.prevent_organization_id_change();

DROP TRIGGER IF EXISTS trg_request_items_org_immutable ON public.request_items;
CREATE TRIGGER trg_request_items_org_immutable
  BEFORE UPDATE ON public.request_items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_organization_id_change();

DROP TRIGGER IF EXISTS trg_notifications_org_immutable ON public.notifications;
CREATE TRIGGER trg_notifications_org_immutable
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.prevent_organization_id_change();

DROP TRIGGER IF EXISTS trg_org_members_org_immutable ON public.organization_members;
CREATE TRIGGER trg_org_members_org_immutable
  BEFORE UPDATE ON public.organization_members
  FOR EACH ROW EXECUTE FUNCTION public.prevent_organization_id_change();

DROP TRIGGER IF EXISTS trg_org_invitations_org_immutable ON public.organization_invitations;
CREATE TRIGGER trg_org_invitations_org_immutable
  BEFORE UPDATE ON public.organization_invitations
  FOR EACH ROW EXECUTE FUNCTION public.prevent_organization_id_change();

-- 3.6 Concurrency-safe trigger protecting the last active admin of an organization
CREATE OR REPLACE FUNCTION public.prevent_last_org_admin_removal()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_remaining_admins integer;
BEGIN
  -- Only act when an active admin is being deleted, demoted, or deactivated
  IF OLD.role = 'admin'::public.app_role AND OLD.status = 'active' THEN
    IF TG_OP = 'DELETE'
       OR NEW.role <> 'admin'::public.app_role
       OR NEW.status <> 'active' THEN

      -- Acquire an exclusive row lock on the parent organization row.
      -- This serializes concurrent admin removals/demotions for the same organization
      -- and also checks if the parent organization still exists (allowing ON DELETE CASCADE
      -- when the organization itself is being deleted).
      PERFORM 1
      FROM public.organizations o
      WHERE o.id = OLD.organization_id
      FOR UPDATE;

      IF NOT FOUND THEN
        -- Parent organization is being deleted in the current transaction; allow cascade.
        RETURN OLD;
      END IF;

      -- Count and lock remaining active admins for this organization
      SELECT count(*)::integer INTO v_remaining_admins
      FROM (
        SELECT 1
        FROM public.organization_members om
        WHERE om.organization_id = OLD.organization_id
          AND om.id <> OLD.id
          AND om.role = 'admin'::public.app_role
          AND om.status = 'active'
        FOR UPDATE
      ) locked_admins;

      IF v_remaining_admins < 1 THEN
        RAISE EXCEPTION 'cannot_remove_last_active_admin: organization % must retain at least one active admin', OLD.organization_id
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_last_org_admin_removal() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_prevent_last_org_admin_removal ON public.organization_members;
CREATE TRIGGER trg_prevent_last_org_admin_removal
  BEFORE UPDATE OR DELETE ON public.organization_members
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_last_org_admin_removal();


-- ─── STEP 4: Tenant-Aware Membership Functions & RPCs ───────────────────────

-- 4.1 Check active membership in an organization
CREATE OR REPLACE FUNCTION public.is_org_member(_user_id uuid, _org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT _user_id IS NOT NULL
    AND _org_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.organization_members om
      WHERE om.user_id = _user_id
        AND om.organization_id = _org_id
        AND om.status = 'active'
    );
$$;

REVOKE ALL ON FUNCTION public.is_org_member(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_org_member(uuid, uuid) TO authenticated, service_role;

-- 4.2 Check active role(s) in an organization (array overload)
CREATE OR REPLACE FUNCTION public.has_org_role(_user_id uuid, _org_id uuid, _roles public.app_role[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT _user_id IS NOT NULL
    AND _org_id IS NOT NULL
    AND _roles IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.organization_members om
      WHERE om.user_id = _user_id
        AND om.organization_id = _org_id
        AND om.status = 'active'
        AND om.role = ANY(_roles)
    );
$$;

REVOKE ALL ON FUNCTION public.has_org_role(uuid, uuid, public.app_role[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_org_role(uuid, uuid, public.app_role[]) TO authenticated, service_role;

-- 4.3 Check active single role in an organization (single-role overload)
CREATE OR REPLACE FUNCTION public.has_org_role(_user_id uuid, _org_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.has_org_role(_user_id, _org_id, ARRAY[_role]);
$$;

REVOKE ALL ON FUNCTION public.has_org_role(uuid, uuid, public.app_role) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_org_role(uuid, uuid, public.app_role) TO authenticated, service_role;

-- 4.4 Check whether two users share at least one active organization (profile visibility)
CREATE OR REPLACE FUNCTION public.shares_active_org(_viewer_id uuid, _target_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT _viewer_id IS NOT NULL
    AND _target_user_id IS NOT NULL
    AND (
      _viewer_id = _target_user_id
      OR EXISTS (
        SELECT 1
        FROM public.organization_members m1
        JOIN public.organization_members m2
          ON m1.organization_id = m2.organization_id
        WHERE m1.user_id = _viewer_id
          AND m2.user_id = _target_user_id
          AND m1.status = 'active'
          AND m2.status = 'active'
      )
    );
$$;

REVOKE ALL ON FUNCTION public.shares_active_org(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.shares_active_org(uuid, uuid) TO authenticated, service_role;

-- 4.5 RPC: Atomic organization creation assigning the authenticated caller as initial admin
CREATE OR REPLACE FUNCTION public.create_organization_with_admin(
  p_name text,
  p_slug text DEFAULT NULL
)
RETURNS public.organizations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id   uuid;
  v_clean_name text;
  v_base_slug  text;
  v_final_slug text;
  v_org        public.organizations;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'unauthenticated' USING ERRCODE = '42501';
  END IF;

  v_clean_name := trim(coalesce(p_name, ''));
  IF char_length(v_clean_name) < 2 OR char_length(v_clean_name) > 120 THEN
    RAISE EXCEPTION 'invalid_organization_name' USING ERRCODE = '22023';
  END IF;

  IF p_slug IS NOT NULL AND trim(p_slug) <> '' THEN
    v_base_slug := lower(trim(p_slug));
  ELSE
    v_base_slug := regexp_replace(lower(v_clean_name), '[^a-z0-9]+', '-', 'g');
    v_base_slug := trim(both '-' from v_base_slug);
  END IF;

  IF char_length(v_base_slug) < 2 THEN
    v_base_slug := 'org-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  END IF;

  v_final_slug := left(v_base_slug, 120);

  IF EXISTS (SELECT 1 FROM public.organizations o WHERE o.slug = v_final_slug) THEN
    IF p_slug IS NOT NULL AND trim(p_slug) <> '' THEN
      RAISE EXCEPTION 'organization_slug_taken' USING ERRCODE = '23505';
    END IF;
    v_final_slug := left(v_base_slug, 110) || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  END IF;

  INSERT INTO public.organizations (name, slug, created_by)
  VALUES (v_clean_name, v_final_slug, v_user_id)
  RETURNING * INTO v_org;

  INSERT INTO public.organization_members (organization_id, user_id, role, status, invited_by)
  VALUES (v_org.id, v_user_id, 'admin'::public.app_role, 'active', v_user_id);

  UPDATE public.profiles
  SET active_organization_id = COALESCE(active_organization_id, v_org.id)
  WHERE id = v_user_id;

  RETURN v_org;
END;
$$;

REVOKE ALL ON FUNCTION public.create_organization_with_admin(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_organization_with_admin(text, text) TO authenticated;

-- 4.6 RPC: Create an organization invitation (restricted to active org admins)
CREATE OR REPLACE FUNCTION public.create_organization_invitation(
  p_organization_id uuid,
  p_email text,
  p_role public.app_role,
  p_token_hash text,
  p_expires_in_hours integer DEFAULT 168
)
RETURNS public.organization_invitations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id     uuid;
  v_clean_email text;
  v_clean_hash  text;
  v_inv         public.organization_invitations;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'unauthenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.has_org_role(v_user_id, p_organization_id, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'forbidden_not_org_admin' USING ERRCODE = '42501';
  END IF;

  v_clean_email := lower(trim(coalesce(p_email, '')));
  IF char_length(v_clean_email) < 5 OR position('@' in v_clean_email) <= 1 THEN
    RAISE EXCEPTION 'invalid_invitation_email' USING ERRCODE = '22023';
  END IF;

  v_clean_hash := lower(trim(coalesce(p_token_hash, '')));
  IF length(v_clean_hash) <> 64 OR v_clean_hash !~ '^[0-9a-f]+$' THEN
    RAISE EXCEPTION 'invalid_invitation_token_hash' USING ERRCODE = '22023';
  END IF;

  IF p_expires_in_hours IS NULL OR p_expires_in_hours < 1 OR p_expires_in_hours > 720 THEN
    RAISE EXCEPTION 'invalid_invitation_expiration' USING ERRCODE = '22023';
  END IF;

  -- Check if target email is already an active member of this organization
  IF EXISTS (
    SELECT 1
    FROM public.organization_members om
    JOIN auth.users u ON u.id = om.user_id
    WHERE om.organization_id = p_organization_id
      AND om.status = 'active'
      AND lower(trim(u.email)) = v_clean_email
  ) THEN
    RAISE EXCEPTION 'user_already_active_member' USING ERRCODE = '23505';
  END IF;

  -- Mark any previously expired pending invitations for the same email as 'expired'
  UPDATE public.organization_invitations
  SET status = 'expired'
  WHERE organization_id = p_organization_id
    AND lower(trim(email)) = v_clean_email
    AND status = 'pending'
    AND expires_at <= now();

  INSERT INTO public.organization_invitations (
    organization_id,
    email,
    role,
    token_hash,
    status,
    invited_by,
    expires_at
  )
  VALUES (
    p_organization_id,
    v_clean_email,
    COALESCE(p_role, 'requestor'::public.app_role),
    v_clean_hash,
    'pending',
    v_user_id,
    now() + make_interval(hours => p_expires_in_hours)
  )
  RETURNING * INTO v_inv;

  RETURN v_inv;
END;
$$;

REVOKE ALL ON FUNCTION public.create_organization_invitation(uuid, text, public.app_role, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_organization_invitation(uuid, text, public.app_role, text, integer) TO authenticated;

-- 4.7 RPC: Accept an organization invitation by token hash
CREATE OR REPLACE FUNCTION public.accept_organization_invitation(
  p_token_hash text
)
RETURNS public.organization_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id    uuid;
  v_user_email text;
  v_clean_hash text;
  v_inv        public.organization_invitations;
  v_member     public.organization_members;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'unauthenticated' USING ERRCODE = '42501';
  END IF;

  v_clean_hash := lower(trim(coalesce(p_token_hash, '')));
  IF length(v_clean_hash) <> 64 OR v_clean_hash !~ '^[0-9a-f]+$' THEN
    RAISE EXCEPTION 'invalid_invitation_token' USING ERRCODE = '22023';
  END IF;

  SELECT lower(trim(u.email)) INTO v_user_email
  FROM auth.users u
  WHERE u.id = v_user_id;

  IF v_user_email IS NULL THEN
    RAISE EXCEPTION 'user_email_not_found' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inv
  FROM public.organization_invitations oi
  WHERE oi.token_hash = v_clean_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'invitation_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_inv.status <> 'pending' THEN
    RAISE EXCEPTION 'invitation_not_pending: current status is %', v_inv.status
      USING ERRCODE = '23514';
  END IF;

  IF v_inv.expires_at <= now() THEN
    RAISE EXCEPTION 'invitation_expired' USING ERRCODE = '23514';
  END IF;

  IF lower(trim(v_inv.email)) <> v_user_email THEN
    RAISE EXCEPTION 'invitation_email_mismatch' USING ERRCODE = '42501';
  END IF;

  -- Insert membership or reactivate an inactive membership (never demotes an already active member)
  INSERT INTO public.organization_members (
    organization_id,
    user_id,
    role,
    status,
    invited_by
  )
  VALUES (
    v_inv.organization_id,
    v_user_id,
    v_inv.role,
    'active',
    v_inv.invited_by
  )
  ON CONFLICT (organization_id, user_id) DO UPDATE
    SET role = CASE
                 WHEN public.organization_members.status = 'inactive' THEN EXCLUDED.role
                 ELSE public.organization_members.role
               END,
        status = 'active',
        invited_by = EXCLUDED.invited_by
  RETURNING * INTO v_member;

  UPDATE public.organization_invitations
  SET status = 'accepted',
      accepted_at = now(),
      accepted_by = v_user_id
  WHERE id = v_inv.id;

  UPDATE public.profiles
  SET active_organization_id = COALESCE(active_organization_id, v_inv.organization_id)
  WHERE id = v_user_id;

  RETURN v_member;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_organization_invitation(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_organization_invitation(text) TO authenticated;


-- ─── STEP 5: Compatibility & Lockdown of Legacy public.user_roles ───────────
-- public.user_roles is retained temporarily so existing frontend code does not
-- crash before Phase 3C, but it is stripped of all cross-user visibility and
-- all client write policies, and is NO LONGER used by any RLS policy on any
-- business or governance table.

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read roles" ON public.user_roles;
DROP POLICY IF EXISTS "Admins can insert roles" ON public.user_roles;
DROP POLICY IF EXISTS "Admins can update roles" ON public.user_roles;
DROP POLICY IF EXISTS "Admins can delete roles" ON public.user_roles;
DROP POLICY IF EXISTS "Users can read own legacy role" ON public.user_roles;

CREATE POLICY "Users can read own legacy role"
  ON public.user_roles FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());


-- ─── STEP 6: Organization-Scoped RLS Policies Across All Tables ─────────────

-- 6.1 public.organizations
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org members can read own organizations" ON public.organizations;
CREATE POLICY "Org members can read own organizations"
  ON public.organizations FOR SELECT
  TO authenticated
  USING (public.is_org_member(auth.uid(), id));

DROP POLICY IF EXISTS "Org admins can update organization" ON public.organizations;
CREATE POLICY "Org admins can update organization"
  ON public.organizations FOR UPDATE
  TO authenticated
  USING (public.has_org_role(auth.uid(), id, 'admin'::public.app_role))
  WITH CHECK (public.has_org_role(auth.uid(), id, 'admin'::public.app_role));

DROP POLICY IF EXISTS "Org admins can delete organization" ON public.organizations;
CREATE POLICY "Org admins can delete organization"
  ON public.organizations FOR DELETE
  TO authenticated
  USING (public.has_org_role(auth.uid(), id, 'admin'::public.app_role));

-- 6.2 public.organization_members
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Members can read org memberships" ON public.organization_members;
CREATE POLICY "Members can read org memberships"
  ON public.organization_members FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_org_member(auth.uid(), organization_id)
  );

DROP POLICY IF EXISTS "Org admins can insert members" ON public.organization_members;
CREATE POLICY "Org admins can insert members"
  ON public.organization_members FOR INSERT
  TO authenticated
  WITH CHECK (public.has_org_role(auth.uid(), organization_id, 'admin'::public.app_role));

DROP POLICY IF EXISTS "Org admins can update members" ON public.organization_members;
CREATE POLICY "Org admins can update members"
  ON public.organization_members FOR UPDATE
  TO authenticated
  USING (public.has_org_role(auth.uid(), organization_id, 'admin'::public.app_role))
  WITH CHECK (public.has_org_role(auth.uid(), organization_id, 'admin'::public.app_role));

DROP POLICY IF EXISTS "Org admins or self can delete membership" ON public.organization_members;
CREATE POLICY "Org admins or self can delete membership"
  ON public.organization_members FOR DELETE
  TO authenticated
  USING (
    public.has_org_role(auth.uid(), organization_id, 'admin'::public.app_role)
    OR user_id = auth.uid()
  );

-- 6.3 public.organization_invitations
ALTER TABLE public.organization_invitations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org admins can read invitations" ON public.organization_invitations;
CREATE POLICY "Org admins can read invitations"
  ON public.organization_invitations FOR SELECT
  TO authenticated
  USING (public.has_org_role(auth.uid(), organization_id, 'admin'::public.app_role));

DROP POLICY IF EXISTS "Org admins can insert invitations" ON public.organization_invitations;
CREATE POLICY "Org admins can insert invitations"
  ON public.organization_invitations FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_org_role(auth.uid(), organization_id, 'admin'::public.app_role)
    AND invited_by = auth.uid()
  );

DROP POLICY IF EXISTS "Org admins can update invitations" ON public.organization_invitations;
CREATE POLICY "Org admins can update invitations"
  ON public.organization_invitations FOR UPDATE
  TO authenticated
  USING (public.has_org_role(auth.uid(), organization_id, 'admin'::public.app_role))
  WITH CHECK (public.has_org_role(auth.uid(), organization_id, 'admin'::public.app_role));

DROP POLICY IF EXISTS "Org admins can delete invitations" ON public.organization_invitations;
CREATE POLICY "Org admins can delete invitations"
  ON public.organization_invitations FOR DELETE
  TO authenticated
  USING (public.has_org_role(auth.uid(), organization_id, 'admin'::public.app_role));

-- 6.4 public.profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admins can read all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Profiles select self or shared active org" ON public.profiles;
DROP POLICY IF EXISTS "Profiles insert own" ON public.profiles;
DROP POLICY IF EXISTS "Profiles update own" ON public.profiles;

CREATE POLICY "Profiles select self or shared active org"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (public.shares_active_org(auth.uid(), id));

CREATE POLICY "Profiles insert own"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (
    id = auth.uid()
    AND (
      active_organization_id IS NULL
      OR public.is_org_member(auth.uid(), active_organization_id)
    )
  );

CREATE POLICY "Profiles update own"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND (
      active_organization_id IS NULL
      OR public.is_org_member(auth.uid(), active_organization_id)
    )
  );

-- 6.5 public.categories
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read categories" ON public.categories;
DROP POLICY IF EXISTS "Admins can insert categories" ON public.categories;
DROP POLICY IF EXISTS "Admins can update categories" ON public.categories;
DROP POLICY IF EXISTS "Admins can delete categories" ON public.categories;
DROP POLICY IF EXISTS "Enable read access for all authenticated users" ON public.categories;
DROP POLICY IF EXISTS "Enable insert for admin and manager" ON public.categories;
DROP POLICY IF EXISTS "Enable update for admin and manager" ON public.categories;
DROP POLICY IF EXISTS "Enable delete for admin and manager" ON public.categories;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.categories;
DROP POLICY IF EXISTS "Org members can read categories" ON public.categories;
DROP POLICY IF EXISTS "Org admins and managers can insert categories" ON public.categories;
DROP POLICY IF EXISTS "Org admins and managers can update categories" ON public.categories;
DROP POLICY IF EXISTS "Org admins and managers can delete categories" ON public.categories;

CREATE POLICY "Org members can read categories"
  ON public.categories FOR SELECT
  TO authenticated
  USING (public.is_org_member(auth.uid(), organization_id));

CREATE POLICY "Org admins and managers can insert categories"
  ON public.categories FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  );

CREATE POLICY "Org admins and managers can update categories"
  ON public.categories FOR UPDATE
  TO authenticated
  USING (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  )
  WITH CHECK (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  );

CREATE POLICY "Org admins and managers can delete categories"
  ON public.categories FOR DELETE
  TO authenticated
  USING (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  );

-- 6.6 public.suppliers
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Admin and manager can insert suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Admin and manager can update suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Admin and manager can delete suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Org members can read suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Org admins and managers can insert suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Org admins and managers can update suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Org admins and managers can delete suppliers" ON public.suppliers;

CREATE POLICY "Org members can read suppliers"
  ON public.suppliers FOR SELECT
  TO authenticated
  USING (public.is_org_member(auth.uid(), organization_id));

CREATE POLICY "Org admins and managers can insert suppliers"
  ON public.suppliers FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  );

CREATE POLICY "Org admins and managers can update suppliers"
  ON public.suppliers FOR UPDATE
  TO authenticated
  USING (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  )
  WITH CHECK (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  );

CREATE POLICY "Org admins and managers can delete suppliers"
  ON public.suppliers FOR DELETE
  TO authenticated
  USING (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  );

-- 6.7 public.locations
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read locations" ON public.locations;
DROP POLICY IF EXISTS "Admins can insert locations" ON public.locations;
DROP POLICY IF EXISTS "Admins can update locations" ON public.locations;
DROP POLICY IF EXISTS "Admins can delete locations" ON public.locations;
DROP POLICY IF EXISTS "Org members can read locations" ON public.locations;
DROP POLICY IF EXISTS "Org admins and managers can insert locations" ON public.locations;
DROP POLICY IF EXISTS "Org admins and managers can update locations" ON public.locations;
DROP POLICY IF EXISTS "Org admins can delete locations" ON public.locations;

CREATE POLICY "Org members can read locations"
  ON public.locations FOR SELECT
  TO authenticated
  USING (public.is_org_member(auth.uid(), organization_id));

CREATE POLICY "Org admins and managers can insert locations"
  ON public.locations FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  );

CREATE POLICY "Org admins and managers can update locations"
  ON public.locations FOR UPDATE
  TO authenticated
  USING (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  )
  WITH CHECK (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  );

CREATE POLICY "Org admins can delete locations"
  ON public.locations FOR DELETE
  TO authenticated
  USING (public.has_org_role(auth.uid(), organization_id, 'admin'::public.app_role));

-- 6.8 public.items
ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read items" ON public.items;
DROP POLICY IF EXISTS "Admin and manager can insert items" ON public.items;
DROP POLICY IF EXISTS "Admin and manager can update items" ON public.items;
DROP POLICY IF EXISTS "Admin and manager can delete items" ON public.items;
DROP POLICY IF EXISTS "Org members can read items" ON public.items;
DROP POLICY IF EXISTS "Org admins and managers can insert items" ON public.items;
DROP POLICY IF EXISTS "Org admins and managers can update items" ON public.items;
DROP POLICY IF EXISTS "Org admins and managers can delete items" ON public.items;

CREATE POLICY "Org members can read items"
  ON public.items FOR SELECT
  TO authenticated
  USING (public.is_org_member(auth.uid(), organization_id));

CREATE POLICY "Org admins and managers can insert items"
  ON public.items FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  );

CREATE POLICY "Org admins and managers can update items"
  ON public.items FOR UPDATE
  TO authenticated
  USING (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  )
  WITH CHECK (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  );

CREATE POLICY "Org admins and managers can delete items"
  ON public.items FOR DELETE
  TO authenticated
  USING (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  );

-- 6.9 public.stock_movements
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read movements" ON public.stock_movements;
DROP POLICY IF EXISTS "Admin and manager can insert movements" ON public.stock_movements;
DROP POLICY IF EXISTS "Org members can read movements" ON public.stock_movements;
DROP POLICY IF EXISTS "Org admins and managers can insert movements" ON public.stock_movements;

CREATE POLICY "Org members can read movements"
  ON public.stock_movements FOR SELECT
  TO authenticated
  USING (public.is_org_member(auth.uid(), organization_id));

CREATE POLICY "Org admins and managers can insert movements"
  ON public.stock_movements FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
    AND (performed_by IS NULL OR performed_by = auth.uid())
  );

-- 6.10 public.purchase_orders
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read purchase_orders" ON public.purchase_orders;
DROP POLICY IF EXISTS "Admin and manager can insert purchase_orders" ON public.purchase_orders;
DROP POLICY IF EXISTS "Admin and manager can update purchase_orders" ON public.purchase_orders;
DROP POLICY IF EXISTS "Admin and manager can delete purchase_orders" ON public.purchase_orders;
DROP POLICY IF EXISTS "Org members can read purchase_orders" ON public.purchase_orders;
DROP POLICY IF EXISTS "Org admins and managers can insert purchase_orders" ON public.purchase_orders;
DROP POLICY IF EXISTS "Org admins and managers can update purchase_orders" ON public.purchase_orders;
DROP POLICY IF EXISTS "Org admins and managers can delete purchase_orders" ON public.purchase_orders;

CREATE POLICY "Org members can read purchase_orders"
  ON public.purchase_orders FOR SELECT
  TO authenticated
  USING (public.is_org_member(auth.uid(), organization_id));

CREATE POLICY "Org admins and managers can insert purchase_orders"
  ON public.purchase_orders FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
    AND (created_by IS NULL OR created_by = auth.uid())
  );

CREATE POLICY "Org admins and managers can update purchase_orders"
  ON public.purchase_orders FOR UPDATE
  TO authenticated
  USING (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  )
  WITH CHECK (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  );

CREATE POLICY "Org admins and managers can delete purchase_orders"
  ON public.purchase_orders FOR DELETE
  TO authenticated
  USING (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  );

-- 6.11 public.purchase_order_items
ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read purchase_order_items" ON public.purchase_order_items;
DROP POLICY IF EXISTS "Admin and manager can insert purchase_order_items" ON public.purchase_order_items;
DROP POLICY IF EXISTS "Admin and manager can update purchase_order_items" ON public.purchase_order_items;
DROP POLICY IF EXISTS "Admin and manager can delete purchase_order_items" ON public.purchase_order_items;
DROP POLICY IF EXISTS "Org members can read purchase_order_items" ON public.purchase_order_items;
DROP POLICY IF EXISTS "Org admins and managers can insert purchase_order_items" ON public.purchase_order_items;
DROP POLICY IF EXISTS "Org admins and managers can update purchase_order_items" ON public.purchase_order_items;
DROP POLICY IF EXISTS "Org admins and managers can delete purchase_order_items" ON public.purchase_order_items;

CREATE POLICY "Org members can read purchase_order_items"
  ON public.purchase_order_items FOR SELECT
  TO authenticated
  USING (public.is_org_member(auth.uid(), organization_id));

CREATE POLICY "Org admins and managers can insert purchase_order_items"
  ON public.purchase_order_items FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  );

CREATE POLICY "Org admins and managers can update purchase_order_items"
  ON public.purchase_order_items FOR UPDATE
  TO authenticated
  USING (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  )
  WITH CHECK (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  );

CREATE POLICY "Org admins and managers can delete purchase_order_items"
  ON public.purchase_order_items FOR DELETE
  TO authenticated
  USING (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  );

-- 6.12 public.inventory_requests
ALTER TABLE public.inventory_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own requests" ON public.inventory_requests;
DROP POLICY IF EXISTS "Authenticated can insert requests" ON public.inventory_requests;
DROP POLICY IF EXISTS "Admin and manager can update requests" ON public.inventory_requests;
DROP POLICY IF EXISTS "Admins can delete requests" ON public.inventory_requests;
DROP POLICY IF EXISTS "Org members can read own or managed requests" ON public.inventory_requests;
DROP POLICY IF EXISTS "Org members can insert own requests" ON public.inventory_requests;
DROP POLICY IF EXISTS "Org admins and managers can update requests" ON public.inventory_requests;
DROP POLICY IF EXISTS "Org admins can delete requests" ON public.inventory_requests;

CREATE POLICY "Org members can read own or managed requests"
  ON public.inventory_requests FOR SELECT
  TO authenticated
  USING (
    public.is_org_member(auth.uid(), organization_id)
    AND (
      requested_by = auth.uid()
      OR public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
    )
  );

CREATE POLICY "Org members can insert own requests"
  ON public.inventory_requests FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_org_member(auth.uid(), organization_id)
    AND requested_by = auth.uid()
  );

CREATE POLICY "Org admins and managers can update requests"
  ON public.inventory_requests FOR UPDATE
  TO authenticated
  USING (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  )
  WITH CHECK (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  );

CREATE POLICY "Org admins can delete requests"
  ON public.inventory_requests FOR DELETE
  TO authenticated
  USING (public.has_org_role(auth.uid(), organization_id, 'admin'::public.app_role));

-- 6.13 public.request_items
ALTER TABLE public.request_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own request items" ON public.request_items;
DROP POLICY IF EXISTS "Users can insert own request items" ON public.request_items;
DROP POLICY IF EXISTS "Admin and manager can update request items" ON public.request_items;
DROP POLICY IF EXISTS "Admin and manager can delete request items" ON public.request_items;
DROP POLICY IF EXISTS "Org members can read own or managed request items" ON public.request_items;
DROP POLICY IF EXISTS "Org members can insert own request items" ON public.request_items;
DROP POLICY IF EXISTS "Org admins and managers can update request items" ON public.request_items;
DROP POLICY IF EXISTS "Org admins and managers can delete request items" ON public.request_items;

CREATE POLICY "Org members can read own or managed request items"
  ON public.request_items FOR SELECT
  TO authenticated
  USING (
    public.is_org_member(auth.uid(), organization_id)
    AND EXISTS (
      SELECT 1 FROM public.inventory_requests r
      WHERE r.id = request_items.request_id
        AND r.organization_id = request_items.organization_id
        AND (
          r.requested_by = auth.uid()
          OR public.has_org_role(auth.uid(), r.organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
        )
    )
  );

CREATE POLICY "Org members can insert own request items"
  ON public.request_items FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_org_member(auth.uid(), organization_id)
    AND EXISTS (
      SELECT 1 FROM public.inventory_requests r
      WHERE r.id = request_items.request_id
        AND r.organization_id = request_items.organization_id
        AND r.requested_by = auth.uid()
        AND r.status = 'pending'
    )
  );

CREATE POLICY "Org admins and managers can update request items"
  ON public.request_items FOR UPDATE
  TO authenticated
  USING (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  )
  WITH CHECK (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  );

CREATE POLICY "Org admins and managers can delete request items"
  ON public.request_items FOR DELETE
  TO authenticated
  USING (
    public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
  );

-- 6.14 public.custom_field_definitions
ALTER TABLE public.custom_field_definitions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read custom_field_definitions" ON public.custom_field_definitions;
DROP POLICY IF EXISTS "Admins can insert custom_field_definitions" ON public.custom_field_definitions;
DROP POLICY IF EXISTS "Admins can update custom_field_definitions" ON public.custom_field_definitions;
DROP POLICY IF EXISTS "Admins can delete custom_field_definitions" ON public.custom_field_definitions;
DROP POLICY IF EXISTS "Org members can read custom_field_definitions" ON public.custom_field_definitions;
DROP POLICY IF EXISTS "Org admins can insert custom_field_definitions" ON public.custom_field_definitions;
DROP POLICY IF EXISTS "Org admins can update custom_field_definitions" ON public.custom_field_definitions;
DROP POLICY IF EXISTS "Org admins can delete custom_field_definitions" ON public.custom_field_definitions;

CREATE POLICY "Org members can read custom_field_definitions"
  ON public.custom_field_definitions FOR SELECT
  TO authenticated
  USING (public.is_org_member(auth.uid(), organization_id));

CREATE POLICY "Org admins can insert custom_field_definitions"
  ON public.custom_field_definitions FOR INSERT
  TO authenticated
  WITH CHECK (public.has_org_role(auth.uid(), organization_id, 'admin'::public.app_role));

CREATE POLICY "Org admins can update custom_field_definitions"
  ON public.custom_field_definitions FOR UPDATE
  TO authenticated
  USING (public.has_org_role(auth.uid(), organization_id, 'admin'::public.app_role))
  WITH CHECK (public.has_org_role(auth.uid(), organization_id, 'admin'::public.app_role));

CREATE POLICY "Org admins can delete custom_field_definitions"
  ON public.custom_field_definitions FOR DELETE
  TO authenticated
  USING (public.has_org_role(auth.uid(), organization_id, 'admin'::public.app_role));

-- 6.15 public.notifications
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users can update own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users and managers can insert notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users can delete own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Org members can read own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Org members and managers can insert notifications" ON public.notifications;
DROP POLICY IF EXISTS "Org members can update own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Org members can delete own notifications" ON public.notifications;

CREATE POLICY "Org members can read own notifications"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    AND public.is_org_member(auth.uid(), organization_id)
  );

CREATE POLICY "Org members and managers can insert notifications"
  ON public.notifications FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_org_member(auth.uid(), organization_id)
    AND (
      user_id = auth.uid()
      OR (
        public.has_org_role(auth.uid(), organization_id, ARRAY['admin'::public.app_role, 'manager'::public.app_role])
        AND public.is_org_member(user_id, organization_id)
      )
    )
  );

CREATE POLICY "Org members can update own notifications"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (
    user_id = auth.uid()
    AND public.is_org_member(auth.uid(), organization_id)
  )
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_org_member(auth.uid(), organization_id)
  );

CREATE POLICY "Org members can delete own notifications"
  ON public.notifications FOR DELETE
  TO authenticated
  USING (
    user_id = auth.uid()
    AND public.is_org_member(auth.uid(), organization_id)
  );
