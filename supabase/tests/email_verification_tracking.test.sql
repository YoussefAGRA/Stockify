-- pgTAP tests for the secured cross-browser email verification tracking.
-- Run locally with: npx supabase test db
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(41);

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
  NOT has_function_privilege('anon', 'public.strip_verification_token_from_identity()', 'execute'),
  'anon cannot execute strip_verification_token_from_identity()'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.strip_verification_token_from_identity()', 'execute'),
  'authenticated cannot execute strip_verification_token_from_identity()'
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

-- GoTrue inserts the email identity with identity_data built from the signup metadata.
INSERT INTO auth.identities (provider_id, user_id, identity_data, provider)
VALUES (
  '11111111-1111-4111-8111-111111111111',
  '11111111-1111-4111-8111-111111111111',
  jsonb_build_object(
    'sub', '11111111-1111-4111-8111-111111111111',
    'email', 'valid@example.test',
    'full_name', 'Valid User',
    'verification_token_hash', encode(sha256('token-valid'::bytea), 'hex')
  ),
  'email'
);
SELECT ok(
  NOT ((SELECT identity_data FROM auth.identities
         WHERE user_id = '11111111-1111-4111-8111-111111111111') ? 'verification_token_hash'),
  'verification_token_hash is stripped from auth.identities.identity_data on insert'
);
SELECT is(
  (SELECT identity_data ->> 'email' FROM auth.identities
    WHERE user_id = '11111111-1111-4111-8111-111111111111'),
  'valid@example.test',
  'other identity_data keys are preserved'
);

UPDATE auth.identities
SET identity_data = identity_data
  || jsonb_build_object('verification_token_hash', encode(sha256('token-valid'::bytea), 'hex'))
WHERE user_id = '11111111-1111-4111-8111-111111111111';
SELECT ok(
  NOT ((SELECT identity_data FROM auth.identities
         WHERE user_id = '11111111-1111-4111-8111-111111111111') ? 'verification_token_hash'),
  'verification_token_hash is stripped from auth.identities.identity_data on update'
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

-- ─── T7. check_email_confirmed_status contract ───────────────────────────────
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
  '{"confirmed": false, "expired": false, "unknown": true}'::jsonb,
  'unknown hash: reported as unknown, not expired'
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

SET LOCAL ROLE anon;
SELECT is(
  public.check_email_confirmed_status('not-a-hash'),
  '{"confirmed": false, "expired": true}'::jsonb,
  'malformed hash: reported as expired'
);
RESET ROLE;

-- ─── T9. Attempts to target another user ─────────────────────────────────────
-- Anonymous client targeting an arbitrary user through the former RPC.
SET LOCAL ROLE anon;
SELECT throws_ok(
  $$SELECT public.create_email_verification(
      '33333333-3333-4333-8333-333333333333', repeat('c', 64))$$,
  '42883', NULL, 'anon cannot create a tracking row for an arbitrary user (RPC removed)'
);
SELECT throws_ok(
  'SELECT public.capture_email_verification_token()',
  '42501', NULL, 'anon cannot call the trigger function directly'
);
RESET ROLE;

-- Authenticated user 1 targeting user 3.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}';
SELECT throws_ok(
  $$SELECT public.create_email_verification(
      '33333333-3333-4333-8333-333333333333', repeat('d', 64))$$,
  '42883', NULL, 'authenticated cannot create a tracking row for another user (RPC removed)'
);
SELECT throws_ok(
  $$INSERT INTO public.email_verification_tracking (user_id, token_hash)
    VALUES ('33333333-3333-4333-8333-333333333333', repeat('d', 64))$$,
  '42501', NULL, 'authenticated cannot insert a tracking row for another user'
);
SELECT throws_ok(
  $$UPDATE auth.users
    SET raw_user_meta_data = jsonb_build_object('verification_token_hash', repeat('d', 64))
    WHERE id = '33333333-3333-4333-8333-333333333333'$$,
  '42501', NULL, 'authenticated cannot write auth.users to inject a hash'
);
SELECT throws_ok(
  'SELECT public.capture_email_verification_token()',
  '42501', NULL, 'authenticated cannot call the trigger function directly'
);
RESET ROLE;

-- A new signup reusing another user's hash cannot take over that tracking row.
INSERT INTO auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
VALUES (
  '44444444-4444-4444-8444-444444444444',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'reuse@example.test',
  jsonb_build_object('verification_token_hash', encode(sha256('token-valid'::bytea), 'hex')),
  now(), now()
);
SELECT is(
  (SELECT user_id::text FROM public.email_verification_tracking
    WHERE token_hash = encode(sha256('token-valid'::bytea), 'hex')),
  '11111111-1111-4111-8111-111111111111',
  'reused hash: existing tracking row still belongs to its original user'
);
SELECT is(
  (SELECT count(*)::int FROM public.email_verification_tracking
    WHERE user_id = '44444444-4444-4444-8444-444444444444'),
  0,
  'reused hash: no tracking row for the second user'
);

-- Uppercase hex is rejected (the client always sends lowercase SHA-256 hex).
INSERT INTO auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
VALUES (
  '55555555-5555-4555-8555-555555555555',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'upper@example.test',
  jsonb_build_object('verification_token_hash', upper(encode(sha256('token-upper'::bytea), 'hex'))),
  now(), now()
);
SELECT is(
  (SELECT count(*)::int FROM public.email_verification_tracking
    WHERE user_id = '55555555-5555-4555-8555-555555555555'),
  0,
  'uppercase hash: user created without tracking row'
);
-- Same situation as re-registering an unconfirmed email: the hash was never recorded.
SET LOCAL ROLE anon;
SELECT is(
  public.check_email_confirmed_status(encode(sha256('token-upper'::bytea), 'hex')),
  '{"confirmed": false, "expired": false, "unknown": true}'::jsonb,
  'hash never recorded at signup: reported as unknown, not expired'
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
