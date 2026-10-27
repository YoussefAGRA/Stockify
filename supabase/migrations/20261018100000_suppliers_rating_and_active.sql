-- ============================================================================
-- Migration: 20261018100000_suppliers_rating_and_active.sql
-- Purpose:   Phase 3D-1. Add the supplier columns the application already
--            exposes (directory "Rating" column, active/inactive filter in
--            purchase orders) but that never existed in the schema, which made
--            every supplier INSERT fail with PGRST204.
--
-- Additive and non-destructive: existing rows receive the defaults
-- (is_active = true, rating = 0). No data is rewritten or removed.
--
-- Rollback (only if no data depends on these columns):
--   ALTER TABLE public.suppliers DROP CONSTRAINT IF EXISTS suppliers_rating_range;
--   ALTER TABLE public.suppliers DROP COLUMN IF EXISTS rating;
--   ALTER TABLE public.suppliers DROP COLUMN IF EXISTS is_active;
-- ============================================================================

ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS rating numeric(2,1) NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'suppliers_rating_range') THEN
    ALTER TABLE public.suppliers
      ADD CONSTRAINT suppliers_rating_range CHECK (rating >= 0 AND rating <= 5);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_suppliers_org_active
  ON public.suppliers(organization_id, is_active);
