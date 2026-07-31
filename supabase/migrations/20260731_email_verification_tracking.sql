create table if not exists public.email_verification_tracking (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);

alter table public.email_verification_tracking enable row level security;

create index if not exists email_verification_tracking_user_id_idx
  on public.email_verification_tracking(user_id);

create index if not exists email_verification_tracking_expires_at_idx
  on public.email_verification_tracking(expires_at);

-- Revoke default execute/read access
revoke all on table public.email_verification_tracking from anon, authenticated;

-- Function 1: Create tracking
create or replace function public.create_email_verification(
  p_user_id uuid,
  p_token_hash text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null then
    raise exception 'invalid_user';
  end if;

  if p_token_hash is null
     or length(p_token_hash) <> 64
     or p_token_hash !~ '^[0-9a-f]+$' then
    raise exception 'invalid_token_hash';
  end if;

  if not exists (
    select 1
    from auth.users
    where auth.users.id = p_user_id
  ) then
    raise exception 'invalid_user';
  end if;

  insert into public.email_verification_tracking (
    user_id,
    token_hash
  )
  values (
    p_user_id,
    lower(p_token_hash)
  )
  on conflict (token_hash) do nothing;
end;
$$;

-- Function 2: Check status
create or replace function public.check_email_confirmed_status(
  p_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  v_confirmed boolean;
  v_expired boolean;
begin
  if p_token_hash is null
     or length(p_token_hash) <> 64
     or p_token_hash !~ '^[0-9a-f]+$' then
    return jsonb_build_object(
      'confirmed', false,
      'expired', true
    );
  end if;

  select
    auth.users.email_confirmed_at is not null,
    tracking.expires_at <= now()
  into
    v_confirmed,
    v_expired
  from public.email_verification_tracking as tracking
  join auth.users
    on auth.users.id = tracking.user_id
  where tracking.token_hash = lower(p_token_hash)
  limit 1;

  if not found then
    return jsonb_build_object(
      'confirmed', false,
      'expired', true
    );
  end if;

  if v_expired then
    return jsonb_build_object(
      'confirmed', false,
      'expired', true
    );
  end if;

  return jsonb_build_object(
    'confirmed', coalesce(v_confirmed, false),
    'expired', false
  );
end;
$$;

-- Revoke all permissions by default, then explicitly grant execute
revoke all on function public.create_email_verification(uuid, text) from public;
revoke all on function public.check_email_confirmed_status(text) from public;

grant execute on function public.create_email_verification(uuid, text) to anon, authenticated;
grant execute on function public.check_email_confirmed_status(text) to anon, authenticated;
