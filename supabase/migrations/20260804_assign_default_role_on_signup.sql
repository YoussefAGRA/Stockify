-- Migration: Update handle_new_user() to also assign a default role on signup
-- This is idempotent: CREATE OR REPLACE replaces the function body.
-- Existing data is NOT modified or deleted.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
  ON CONFLICT (user_id, role) DO NOTHING;

  RETURN NEW;
END;
$$;
