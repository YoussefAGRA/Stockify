-- pgTAP tests for the secured cross-browser email verification tracking.
-- Run locally with: npx supabase test db
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(25);

-- ─── T1. The unauthorized client-callable RPC is gone ────────────────────────
SELECT hasnt_function(
  'public', 'create_email_verification', ARRAY['uuid', 'text'],
  'create_email_verification(uuid, text) no longer exists'
);

-- ─── T2. Trigger functions are not executable by API roles ───────────────────
SELECT ok(
  NOT has_function_privilege('anon', 'public.capture_email_verification_token()', 'execute'),
  'anon cannot execute capture_email_verification_token()'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.capture_email_verification_token()', 'execute'),
  'authenticated cannot execute capture_email_verification_token()'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.handle_new_user()', 'execute'),
  'anon cannot execute handle_new_user()'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.handle_new_user()', 'execute'),
  'authenticated cannot execute handle_new_user()'
);
SELECT ok(
  has_function_privilege('anon', 'public.check_email_confirmed_status(text)', 'execute'),
  'anon can still execute check_email_confirmed_status(text)'
);

-- ─── T3. Signup with a valid hash creates the tracking row ───────────────────
INSERT INTO auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
VALUES (
  '11111111-1111-4111-8111-111111111111',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'valid@example.test',
  jsonb_build_object(
    'full_name', 'Valid User',
    'verification_token_hash', encode(sha256('token-valid'::bytea), 'hex')
  ),
  now(), now()
);

SELECT is(
  (SELECT count(*)::int FROM public.email_verification_tracking
    WHERE user_id = '11111111-1111-4111-8111-111111111111'
      AND token_hash = encode(sha256('token-valid'::bytea), 'hex')),
  1,
  'signup with a valid hash creates exactly one tracking row'
);
SELECT ok(
  NOT ((SELECT raw_user_meta_data FROM auth.users
         WHERE id = '11111111-1111-4111-8111-111111111111') ? 'verification_token_hash'),
  'verification_token_hash is stripped from raw_user_meta_data'
);
SELECT is(
  (SELECT raw_user_meta_data ->> 'full_name' FROM auth.users
    WHERE id = '11111111-1111-4111-8111-111111111111'),
  'Valid User',
  'other metadata is preserved'
);
SELECT is(
  (SELECT full_name FROM public.profiles WHERE id = '11111111-1111-4111-8111-111111111111'),
  'Valid User',
  'handle_new_user still creates the profile'
);
SELECT is(
  (SELECT role::text FROM public.user_roles WHERE user_id = '11111111-1111-4111-8111-111111111111'),
  'requestor',
  'handle_new_user still assigns the default role'
);

-- ─── T4. Invalid or missing hash never blocks signup ─────────────────────────
INSERT INTO auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
VALUES (
  '22222222-2222-4222-8222-222222222222',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'invalid@example.test',
  jsonb_build_object('verification_token_hash', 'NOT-A-VALID-HASH'),
  now(), now()
);
SELECT is(
  (SELECT count(*)::int FROM public.email_verification_tracking
    WHERE user_id = '22222222-2222-4222-8222-222222222222'),
  0,
  'invalid hash: user created without tracking row'
);
SELECT ok(
  NOT ((SELECT raw_user_meta_data FROM auth.users
         WHERE id = '22222222-2222-4222-8222-222222222222') ? 'verification_token_hash'),
  'invalid hash is stripped from raw_user_meta_data'
);

INSERT INTO auth.users (id, instance_id, aud, role, email, created_at, updated_at)
VALUES (
  '33333333-3333-4333-8333-333333333333',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'nohash@example.test',
  now(), now()
);
SELECT is(
  (SELECT count(*)::int FROM public.email_verification_tracking
    WHERE user_id = '33333333-3333-4333-8333-333333333333'),
  0,
  'no hash (and NULL metadata): user created without tracking row'
);

-- ─── T5. Updating metadata after signup creates nothing ──────────────────────
-- GoTrue rewrites the full metadata (including the signup key) right after the INSERT.
UPDATE auth.users
SET raw_user_meta_data = jsonb_build_object(
  'full_name', 'Valid User',
  'email_verified', true,
  'verification_token_hash', encode(sha256('token-valid'::bytea), 'hex')
)
WHERE id = '11111111-1111-4111-8111-111111111111';
SELECT ok(
  NOT ((SELECT raw_user_meta_data FROM auth.users
         WHERE id = '11111111-1111-4111-8111-111111111111') ? 'verification_token_hash'),
  'metadata rewrite after signup: key is stripped again'
);
SELECT is(
  (SELECT count(*)::int FROM public.email_verification_tracking
    WHERE user_id = '11111111-1111-4111-8111-111111111111'),
  1,
  'metadata rewrite after signup: no extra tracking row'
);

UPDATE auth.users
SET raw_user_meta_data = jsonb_build_object(
  'verification_token_hash', encode(sha256('token-update'::bytea), 'hex')
)
WHERE id = '33333333-3333-4333-8333-333333333333';
SELECT is(
  (SELECT count(*)::int FROM public.email_verification_tracking
    WHERE token_hash = encode(sha256('token-update'::bytea), 'hex')),
  0,
  'metadata update on an existing user does not create a tracking row'
);

-- ─── T6. The table stays closed to API roles ─────────────────────────────────
SET LOCAL ROLE anon;
SELECT throws_ok(
  'SELECT * FROM public.email_verification_tracking',
  '42501', NULL, 'anon cannot read email_verification_tracking'
);
SELECT throws_ok(
  $$INSERT INTO public.email_verification_tracking (user_id, token_hash)
    VALUES ('11111111-1111-4111-8111-111111111111', repeat('a', 64))$$,
  '42501', NULL, 'anon cannot insert into email_verification_tracking'
);
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT throws_ok(
  'SELECT * FROM public.email_verification_tracking',
  '42501', NULL, 'authenticated cannot read email_verification_tracking'
);
RESET ROLE;

-- ─── T7. check_email_confirmed_status contract is unchanged ──────────────────
SET LOCAL ROLE anon;
SELECT is(
  public.check_email_confirmed_status(encode(sha256('token-valid'::bytea), 'hex')),
  '{"confirmed": false, "expired": false}'::jsonb,
  'unconfirmed user: confirmed=false, expired=false'
);
RESET ROLE;

UPDATE auth.users SET email_confirmed_at = now()
WHERE id = '11111111-1111-4111-8111-111111111111';

SET LOCAL ROLE anon;
SELECT is(
  public.check_email_confirmed_status(encode(sha256('token-valid'::bytea), 'hex')),
  '{"confirmed": true, "expired": false}'::jsonb,
  'confirmed user: confirmed=true, expired=false'
);
SELECT is(
  public.check_email_confirmed_status(encode(sha256('unknown'::bytea), 'hex')),
  '{"confirmed": false, "expired": true}'::jsonb,
  'unknown hash: reported as expired'
);
RESET ROLE;

UPDATE public.email_verification_tracking SET expires_at = now() - interval '1 minute'
WHERE user_id = '11111111-1111-4111-8111-111111111111';

SET LOCAL ROLE anon;
SELECT is(
  public.check_email_confirmed_status(encode(sha256('token-valid'::bytea), 'hex')),
  '{"confirmed": false, "expired": true}'::jsonb,
  'expired tracking row: reported as expired'
);
RESET ROLE;

-- ─── T8. The deferred foreign key is still enforced ──────────────────────────
SET CONSTRAINTS email_verification_tracking_user_id_fkey IMMEDIATE;
SELECT throws_ok(
  $$INSERT INTO public.email_verification_tracking (user_id, token_hash)
    VALUES ('99999999-9999-4999-8999-999999999999', repeat('b', 64))$$,
  '23503', NULL, 'tracking row for a non-existent user violates the foreign key'
);

SELECT * FROM finish();
ROLLBACK;
