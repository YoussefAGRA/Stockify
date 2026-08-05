-- Migration: Enforce single role per user

-- 1. Check for duplicates and fail explicitly if any user has multiple roles
DO $$
DECLARE
  v_duplicate_count INT;
BEGIN
  SELECT count(1) INTO v_duplicate_count
  FROM (
    SELECT user_id
    FROM public.user_roles
    GROUP BY user_id
    HAVING count(1) > 1
  ) sub;

  IF v_duplicate_count > 0 THEN
    RAISE EXCEPTION 'Cannot enforce single role: % users have multiple roles. Please resolve duplicates manually.', v_duplicate_count;
  END IF;
END $$;

-- 2. Drop the old composite unique constraint and add the new one
ALTER TABLE public.user_roles DROP CONSTRAINT IF EXISTS user_roles_user_id_role_key;
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_user_id_key UNIQUE (user_id);

-- 3. Assign 'requestor' to existing accounts without a role
INSERT INTO public.user_roles (user_id, role)
SELECT users.id, 'requestor'
FROM auth.users AS users
WHERE NOT EXISTS (
  SELECT 1
  FROM public.user_roles AS roles
  WHERE roles.user_id = users.id
)
ON CONFLICT (user_id) DO NOTHING;

-- 4. Update the trigger function to use the new constraint
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $func$
BEGIN
  -- Create profile
  INSERT INTO public.profiles (id, full_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    COALESCE(NEW.raw_user_meta_data ->> 'avatar_url', '')
  )
  ON CONFLICT (id) DO NOTHING;

  -- Assign default role ('requestor') if no role exists yet
  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'requestor')
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$func$;
