-- ============================================================================
-- Migration: 20261018110000_locations_type_address_active.sql
-- Purpose:   Phase 3D-2. Add the location columns the application already
--            exposes (hierarchy type, address, active flag, updated_at) but
--            that never existed in the schema, so locations can be managed in
--            real (non-demo) mode.
--
-- Additive and non-destructive. When the columns are first created, existing
-- rows receive a type derived from their depth in the hierarchy
-- (0 warehouse, 1 zone, 2 aisle, 3 shelf, 4+ bin, mirroring the hierarchy
-- the UI enforces), is_active = true and updated_at = created_at.
-- Re-running the migration changes nothing. No row is deleted.
--
-- Rollback (only if no data depends on these columns):
--   DROP TRIGGER IF EXISTS locations_updated_at ON public.locations;
--   ALTER TABLE public.locations DROP CONSTRAINT IF EXISTS locations_type_check;
--   ALTER TABLE public.locations
--     DROP COLUMN IF EXISTS type, DROP COLUMN IF EXISTS address,
--     DROP COLUMN IF EXISTS is_active, DROP COLUMN IF EXISTS updated_at;
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'locations' AND column_name = 'type'
  ) THEN
    ALTER TABLE public.locations ADD COLUMN type text NOT NULL DEFAULT 'warehouse';

    WITH RECURSIVE tree AS (
      SELECT l.id, 0 AS depth
      FROM public.locations l
      WHERE l.parent_id IS NULL
      UNION ALL
      SELECT child.id, tree.depth + 1
      FROM public.locations child
      JOIN tree ON child.parent_id = tree.id
      WHERE tree.depth < 32
    )
    UPDATE public.locations l
    SET type = CASE tree.depth
                 WHEN 0 THEN 'warehouse'
                 WHEN 1 THEN 'zone'
                 WHEN 2 THEN 'aisle'
                 WHEN 3 THEN 'shelf'
                 ELSE 'bin'
               END
    FROM tree
    WHERE l.id = tree.id
      AND tree.depth > 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'locations' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.locations ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
    UPDATE public.locations SET updated_at = created_at;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'locations_type_check') THEN
    ALTER TABLE public.locations
      ADD CONSTRAINT locations_type_check
      CHECK (type IN ('warehouse', 'zone', 'aisle', 'shelf', 'bin'));
  END IF;
END $$;

ALTER TABLE public.locations
  ADD COLUMN IF NOT EXISTS address text;

ALTER TABLE public.locations
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

DROP TRIGGER IF EXISTS locations_updated_at ON public.locations;
CREATE TRIGGER locations_updated_at
  BEFORE UPDATE ON public.locations
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_locations_org_parent
  ON public.locations(organization_id, parent_id);
