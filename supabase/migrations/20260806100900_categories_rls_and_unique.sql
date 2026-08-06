-- 1. Index unique sur le nom de catégorie (insensible à la casse et aux espaces)
-- Note: Si la création échoue, cela signifie qu'il y a déjà des doublons à nettoyer manuellement.
CREATE UNIQUE INDEX IF NOT EXISTS categories_name_lower_idx 
ON public.categories (lower(trim(name)));

-- 2. Fonction d'autorisation sécurisée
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
  -- Si l'utilisateur n'est pas authentifié, auth.uid() est null
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  SELECT role INTO v_role
  FROM public.user_roles
  WHERE user_id = auth.uid()
  LIMIT 1;

  RETURN v_role = ANY(allowed_roles);
END;
$$;

-- 3. Activation de RLS sur categories
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

-- 4. Suppression des anciennes policies (idempotence)
DROP POLICY IF EXISTS "Enable read access for all authenticated users" ON public.categories;
DROP POLICY IF EXISTS "Enable insert for admin and manager" ON public.categories;
DROP POLICY IF EXISTS "Enable update for admin and manager" ON public.categories;
DROP POLICY IF EXISTS "Enable delete for admin and manager" ON public.categories;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.categories; -- au cas où

-- 5. Création des nouvelles policies
-- Lecture pour tous les utilisateurs authentifiés
CREATE POLICY "Enable read access for all authenticated users"
ON public.categories
FOR SELECT
TO authenticated
USING (true);

-- Création pour admin et manager
CREATE POLICY "Enable insert for admin and manager"
ON public.categories
FOR INSERT
TO authenticated
WITH CHECK (public.has_role(ARRAY['admin', 'manager']));

-- Modification pour admin et manager
CREATE POLICY "Enable update for admin and manager"
ON public.categories
FOR UPDATE
TO authenticated
USING (public.has_role(ARRAY['admin', 'manager']))
WITH CHECK (public.has_role(ARRAY['admin', 'manager']));

-- Suppression pour admin et manager
CREATE POLICY "Enable delete for admin and manager"
ON public.categories
FOR DELETE
TO authenticated
USING (public.has_role(ARRAY['admin', 'manager']));
