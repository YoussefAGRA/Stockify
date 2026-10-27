-- Migration: Keep the verification token hash out of auth.identities and report
-- unknown hashes distinctly from expired ones.
--
-- 1. GoTrue builds the email identity's identity_data from the in-memory signup
--    metadata and inserts auth.identities separately, so the auth.users trigger
--    from 20261018130000 never sees it: verification_token_hash stayed persisted
--    in auth.identities.identity_data. A BEFORE INSERT OR UPDATE trigger strips it.
--
-- 2. Re-registering an email that is not yet confirmed returns the existing user
--    without touching its metadata, so no tracking row is created for the new
--    hash. check_email_confirmed_status reported such a hash as expired, and the
--    verify-email screen showed "expired" right after signup. A hash with no
--    tracking row is now reported as unknown (expired = false, unknown = true).
--    Malformed hashes and expired tracking rows are still reported as expired.

-- 1. Strip the hash from identity_data.
CREATE OR REPLACE FUNCTION public.strip_verification_token_from_identity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $func$
BEGIN
  NEW.identity_data := NEW.identity_data - 'verification_token_hash';
  RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS on_auth_identity_strip_verification ON auth.identities;
CREATE TRIGGER on_auth_identity_strip_verification
  BEFORE INSERT OR UPDATE ON auth.identities
  FOR EACH ROW
  WHEN (NEW.identity_data ? 'verification_token_hash')
  EXECUTE FUNCTION public.strip_verification_token_from_identity();

REVOKE ALL ON FUNCTION public.strip_verification_token_from_identity() FROM PUBLIC, anon, authenticated;

-- Remove the key from identities created before this migration (only that key).
UPDATE auth.identities
SET identity_data = identity_data - 'verification_token_hash'
WHERE identity_data ? 'verification_token_hash';

-- 2. Report hashes without a tracking row as unknown. CREATE OR REPLACE keeps the
--    existing EXECUTE grants unchanged.
CREATE OR REPLACE FUNCTION public.check_email_confirmed_status(
  p_token_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
STABLE
AS $func$
DECLARE
  v_confirmed boolean;
  v_expired boolean;
BEGIN
  IF p_token_hash IS NULL
     OR length(p_token_hash) <> 64
     OR p_token_hash !~ '^[0-9a-f]+$' THEN
    RETURN jsonb_build_object('confirmed', false, 'expired', true);
  END IF;

  SELECT
    auth.users.email_confirmed_at IS NOT NULL,
    tracking.expires_at <= now()
  INTO
    v_confirmed,
    v_expired
  FROM public.email_verification_tracking AS tracking
  JOIN auth.users
    ON auth.users.id = tracking.user_id
  WHERE tracking.token_hash = lower(p_token_hash)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('confirmed', false, 'expired', false, 'unknown', true);
  END IF;

  IF v_expired THEN
    RETURN jsonb_build_object('confirmed', false, 'expired', true);
  END IF;

  RETURN jsonb_build_object('confirmed', coalesce(v_confirmed, false), 'expired', false);
END;
$func$;
