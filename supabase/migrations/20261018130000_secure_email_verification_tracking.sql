-- Migration: Secure cross-browser email verification tracking
--
-- Replaces the client-callable RPC public.create_email_verification(uuid, text),
-- which let any anon/authenticated caller attach a tracking token to an arbitrary
-- user id, with a BEFORE INSERT OR UPDATE trigger on auth.users. The tracking row is now
-- created inside the signup transaction itself, so only the client that performed
-- the signup can register a token for the new user.
--
-- The client passes the SHA-256 hash of its token in the signup metadata under
-- 'verification_token_hash'. On INSERT the trigger stores it; on INSERT and UPDATE
-- it strips the key from raw_user_meta_data so it is never persisted on the user
-- record (GoTrue rewrites the metadata with an UPDATE right after the signup INSERT).

-- 1. The BEFORE INSERT trigger runs before the auth.users row exists, so the
--    foreign key is checked at commit time instead of per statement.
ALTER TABLE public.email_verification_tracking
  ALTER CONSTRAINT email_verification_tracking_user_id_fkey
  DEFERRABLE INITIALLY DEFERRED;

-- 2. Capture the verification token hash at signup and keep it out of the stored
--    metadata. Never raises, so a malformed value can never block a signup.
CREATE OR REPLACE FUNCTION public.capture_email_verification_token()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $func$
DECLARE
  v_hash text;
BEGIN
  v_hash := NEW.raw_user_meta_data ->> 'verification_token_hash';

  IF v_hash IS NULL THEN
    RETURN NEW;
  END IF;

  NEW.raw_user_meta_data := NEW.raw_user_meta_data - 'verification_token_hash';

  -- Only the signup INSERT may create a tracking row; later metadata updates cannot.
  IF TG_OP = 'INSERT' AND v_hash ~ '^[0-9a-f]{64}$' THEN
    INSERT INTO public.email_verification_tracking (user_id, token_hash)
    VALUES (NEW.id, v_hash)
    ON CONFLICT (token_hash) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS on_auth_user_capture_verification ON auth.users;
CREATE TRIGGER on_auth_user_capture_verification
  BEFORE INSERT OR UPDATE ON auth.users
  FOR EACH ROW
  WHEN (NEW.raw_user_meta_data ? 'verification_token_hash')
  EXECUTE FUNCTION public.capture_email_verification_token();

-- 3. Trigger functions are never meant to be called by API roles.
REVOKE ALL ON FUNCTION public.capture_email_verification_token() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- 4. Remove the unauthorized client-callable RPC.
DROP FUNCTION IF EXISTS public.create_email_verification(uuid, text);
