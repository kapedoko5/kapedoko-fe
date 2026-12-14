-- =========================================================
-- KapéDoko — Cafe counter staff (invite by link)
-- =========================================================
-- Run AFTER 20261212_loyalty_notifications.sql (needs
-- loyalty_random_token from 20261212_loyalty_cards.sql).
-- Safe to re-run. Additive only: two new tables, new functions.
--
-- Who can work a cafe's counter (stamp cards, vouchers):
--   * the verified owner (is_shop_owner), and
--   * staff the owner invited, while that owner is still the
--     verified owner. If the cafe changes hands, the old
--     owner's staff stop working there automatically; the new
--     owner invites their own.
--
-- Owners invite by LINK, never by email lookup, so owners never
-- search user emails. The raw token is returned once by
-- create_staff_invite and only its SHA-256 is stored. A link
-- works once, for 7 days, and only while signed in. Admins
-- cannot accept invites (admins cannot own or staff a cafe);
-- they manage memberships with admin_remove_shop_staff.
--
-- No profile role is added. is_shop_staff(shop_id) mirrors
-- is_shop_owner in 20260930_cafe_owners_catalog.sql.
-- =========================================================

create table if not exists public.shop_staff (
  shop_id uuid not null references public.shops (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  invited_by uuid references auth.users (id) on delete set null,
  invite_id uuid,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references auth.users (id) on delete set null,
  primary key (shop_id, user_id)
);

comment on table public.shop_staff is
  'Counter staff per cafe. Active only while invited_by is still the verified owner of shop_id.';

alter table public.shop_staff drop constraint if exists shop_staff_status;
alter table public.shop_staff add constraint shop_staff_status
  check (status in ('active', 'removed'));

create index if not exists shop_staff_user_active_idx
  on public.shop_staff (user_id)
  where status = 'active';

create table if not exists public.shop_staff_invites (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null,
  shop_ids uuid[] not null,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  used_by uuid references auth.users (id) on delete set null,
  used_at timestamptz,
  revoked_at timestamptz
);

comment on table public.shop_staff_invites is
  'Single-use staff invite links. Only the SHA-256 of the token is stored.';

alter table public.shop_staff_invites drop constraint if exists shop_staff_invites_shops;
alter table public.shop_staff_invites add constraint shop_staff_invites_shops
  check (cardinality(shop_ids) between 1 and 200);

alter table public.shop_staff_invites drop constraint if exists shop_staff_invites_hash;
alter table public.shop_staff_invites add constraint shop_staff_invites_hash
  check (token_hash ~ '^[0-9a-f]{64}$');

create unique index if not exists shop_staff_invites_token_hash_uidx
  on public.shop_staff_invites (token_hash);

create index if not exists shop_staff_invites_creator_idx
  on public.shop_staff_invites (created_by, created_at desc);

-- --- Membership check ---
create or replace function public.is_shop_staff(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and (
      public.is_shop_owner(p_shop_id)
      or exists (
        select 1
        from public.shop_staff st
        join public.shop_claims c
          on c.shop_id = st.shop_id
         and c.claimant_id = st.invited_by
         and c.status = 'verified'
        where st.shop_id = p_shop_id
          and st.user_id = auth.uid()
          and st.status = 'active'
      )
    );
$$;

comment on function public.is_shop_staff(uuid) is
  'True for the verified owner of the cafe, or active staff invited by its current verified owner.';

create or replace function public.staff_invite_hash(p_token text)
returns text
language sql
immutable
set search_path = public, extensions
as $$
  select encode(digest(coalesce(p_token, ''), 'sha256'), 'hex');
$$;

-- --- RLS ---
alter table public.shop_staff enable row level security;
alter table public.shop_staff_invites enable row level security;

drop policy if exists shop_staff_select_own on public.shop_staff;
create policy shop_staff_select_own
  on public.shop_staff
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists shop_staff_owner_read on public.shop_staff;
create policy shop_staff_owner_read
  on public.shop_staff
  for select
  to authenticated
  using (public.is_shop_owner(shop_id));

drop policy if exists shop_staff_admin_read on public.shop_staff;
create policy shop_staff_admin_read
  on public.shop_staff
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists shop_staff_invites_creator_read on public.shop_staff_invites;
create policy shop_staff_invites_creator_read
  on public.shop_staff_invites
  for select
  to authenticated
  using (created_by = (select auth.uid()));

drop policy if exists shop_staff_invites_admin_read on public.shop_staff_invites;
create policy shop_staff_invites_admin_read
  on public.shop_staff_invites
  for select
  to authenticated
  using (public.is_admin());

-- Reads only. Every write goes through the RPCs below.
revoke all on public.shop_staff from public, anon, authenticated;
revoke all on public.shop_staff_invites from public, anon, authenticated;
grant select on public.shop_staff to authenticated;
-- token_hash stays server-side even for the invite's creator.
grant select (id, shop_ids, created_by, created_at, expires_at, used_by, used_at, revoked_at)
  on public.shop_staff_invites to authenticated;

-- --- Owner RPCs ---

-- Returns the raw token ONCE. Build the link as
-- /app/counter/join/<token> on the client.
create or replace function public.create_staff_invite(p_shop_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  shop_ids uuid[];
  requested integer;
  open_count integer;
  raw_token text;
  created public.shop_staff_invites;
begin
  if uid is null then
    raise exception 'Sign in to invite staff.';
  end if;

  select array(
    select distinct sid
    from unnest(coalesce(p_shop_ids, '{}'::uuid[])) as sid
    where sid is not null
  ) into shop_ids;
  requested := coalesce(cardinality(shop_ids), 0);

  if requested = 0 then
    raise exception 'Choose at least one cafe.';
  end if;
  if requested > 200 then
    raise exception 'Choose at most 200 cafes.';
  end if;

  select array(
    select sid
    from unnest(shop_ids) as sid
    join public.shops s on s.id = sid
    where public.is_shop_owner(sid)
      and s.status = 'approved'
  ) into shop_ids;

  if coalesce(cardinality(shop_ids), 0) <> requested then
    raise exception 'You can only invite staff to approved cafes you manage.';
  end if;

  select count(*)
    into open_count
  from public.shop_staff_invites
  where created_by = uid
    and used_at is null
    and revoked_at is null
    and expires_at > now();
  if open_count >= 20 then
    raise exception 'You have 20 open invite links. Revoke or wait for some to expire first.';
  end if;

  raw_token := public.loyalty_random_token(32);

  insert into public.shop_staff_invites (token_hash, shop_ids, created_by)
  values (public.staff_invite_hash(raw_token), shop_ids, uid)
  returning * into created;

  return jsonb_build_object(
    'id', created.id,
    'token', raw_token,
    'shop_ids', to_jsonb(created.shop_ids),
    'expires_at', created.expires_at
  );
end;
$$;

comment on function public.create_staff_invite(uuid[]) is
  'Owner only. Single-use 7-day invite for approved cafes the caller manages. Returns {id, token, shop_ids, expires_at}; token is shown once.';

create or replace function public.list_my_staff_invites()
returns table (
  id uuid,
  shop_ids uuid[],
  shop_names text[],
  created_at timestamptz,
  expires_at timestamptz,
  used_at timestamptz,
  used_by_name text,
  revoked_at timestamptz,
  state text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    i.id,
    i.shop_ids,
    array(
      select s.name
      from public.shops s
      where s.id = any (i.shop_ids)
      order by s.name
    ),
    i.created_at,
    i.expires_at,
    i.used_at,
    case when i.used_by is null then null else public.loyalty_customer_label(i.used_by) end,
    i.revoked_at,
    case
      when i.revoked_at is not null then 'revoked'
      when i.used_at is not null then 'used'
      when i.expires_at <= now() then 'expired'
      else 'open'
    end
  from public.shop_staff_invites i
  where i.created_by = auth.uid()
    and i.created_at > now() - interval '30 days'
  order by i.created_at desc
  limit 50;
$$;

create or replace function public.revoke_staff_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to manage staff.';
  end if;

  update public.shop_staff_invites
  set revoked_at = now()
  where id = p_invite_id
    and created_by = auth.uid()
    and used_at is null
    and revoked_at is null;

  if not found then
    raise exception 'Invite was not found or is no longer open.';
  end if;
end;
$$;

-- Active staff on cafes the caller owns. Rows invited by a former
-- owner are inert (is_shop_staff ignores them) and are left out.
create or replace function public.list_shop_staff()
returns table (
  shop_id uuid,
  shop_name text,
  user_id uuid,
  display_name text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    st.shop_id,
    s.name,
    st.user_id,
    -- First name + last initial, like the counter shows customers.
    coalesce(nullif(public.loyalty_customer_label(st.user_id), 'Customer'), 'KapéDoko user'),
    st.created_at
  from public.shop_staff st
  join public.shops s on s.id = st.shop_id
  join public.shop_claims owner_claim
    on owner_claim.shop_id = st.shop_id
   and owner_claim.claimant_id = auth.uid()
   and owner_claim.status = 'verified'
  where st.status = 'active'
    and st.invited_by = auth.uid()
  order by s.name, st.created_at;
$$;

create or replace function public.remove_shop_staff(p_shop_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to manage staff.';
  end if;
  if not public.is_shop_owner(p_shop_id) then
    raise exception 'You can only manage staff at cafes you manage.';
  end if;

  update public.shop_staff
  set status = 'removed',
      removed_at = now(),
      removed_by = auth.uid(),
      updated_at = now()
  where shop_id = p_shop_id
    and user_id = p_user_id
    and status = 'active';

  if not found then
    raise exception 'That person is not on this cafe''s counter.';
  end if;
end;
$$;

-- --- Staff RPCs ---
create or replace function public.accept_staff_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  invite public.shop_staff_invites;
  joinable uuid[];
  joined_names text[];
  staff_name text;
begin
  if uid is null then
    raise exception 'Sign in to accept this invite.';
  end if;
  if public.is_admin() then
    raise exception 'Admins cannot join a cafe counter. Use the admin portal instead.';
  end if;
  if p_token is null or btrim(p_token) !~ '^[A-Za-z0-9_-]{32,64}$' then
    raise exception 'This invite link is not valid.';
  end if;

  select * into invite
  from public.shop_staff_invites
  where token_hash = public.staff_invite_hash(btrim(p_token))
  for update;

  if invite.id is null then
    raise exception 'This invite link is not valid.';
  end if;
  if invite.revoked_at is not null or invite.used_at is not null or invite.expires_at <= now() then
    raise exception 'This invite link has expired or was already used. Ask the cafe for a new one.';
  end if;
  if invite.created_by = uid then
    raise exception 'You made this invite. Send it to the person who works your counter.';
  end if;

  -- Only cafes the inviter still owns and that are still listed.
  -- Cafes the acceptor owns already have counter access.
  select array(
    select sid
    from unnest(invite.shop_ids) as sid
    join public.shops s on s.id = sid
    where s.status = 'approved'
      and exists (
        select 1 from public.shop_claims c
        where c.shop_id = sid
          and c.claimant_id = invite.created_by
          and c.status = 'verified'
      )
      and not public.is_shop_owner(sid)
  ) into joinable;

  if coalesce(cardinality(joinable), 0) = 0 then
    raise exception 'This invite no longer covers any cafe. Ask the cafe for a new one.';
  end if;

  if exists (
    select 1
    from unnest(joinable) as sid
    where (
      select count(*) from public.shop_staff st
      where st.shop_id = sid
        and st.status = 'active'
        and st.user_id <> uid
    ) >= 50
  ) then
    raise exception 'One of these cafes already has 50 counter staff.';
  end if;

  insert into public.shop_staff (shop_id, user_id, invited_by, invite_id, status, created_at, updated_at)
  select sid, uid, invite.created_by, invite.id, 'active', now(), now()
  from unnest(joinable) as sid
  on conflict (shop_id, user_id) do update
    set status = 'active',
        invited_by = excluded.invited_by,
        invite_id = excluded.invite_id,
        removed_at = null,
        removed_by = null,
        updated_at = now();

  update public.shop_staff_invites
  set used_by = uid,
      used_at = now()
  where id = invite.id;

  select array(select s.name from public.shops s where s.id = any (joinable) order by s.name)
    into joined_names;

  begin
    staff_name := public.loyalty_customer_label(uid);
    perform public.notify(
      invite.created_by,
      'owner.staff_joined',
      'owner',
      staff_name || ' joined your counter',
      staff_name || ' can now add stamps and redeem vouchers at '
        || array_to_string(joined_names, ', ') || '.',
      '/owner/staff',
      jsonb_build_object('invite_id', invite.id, 'shop_ids', to_jsonb(joinable)),
      'owner.staff_joined:' || invite.id
    );
  exception when others then
    raise warning 'accept_staff_invite notify failed: %', sqlerrm;
  end;

  return jsonb_build_object(
    'shop_ids', to_jsonb(joinable),
    'shop_names', to_jsonb(joined_names)
  );
end;
$$;

comment on function public.accept_staff_invite(text) is
  'Signed-in non-admin joins the counter of every cafe on the invite that the inviter still owns. Single use. Returns {shop_ids, shop_names}.';

-- Cafes the caller can work the counter at: owned, or staffed under
-- the current owner. Approved cafes only.
create or replace function public.list_my_counter_shops()
returns table (
  shop_id uuid,
  shop_name text,
  logo_object_key text,
  role text
)
language sql
stable
security definer
set search_path = public
as $$
  with mine as (
    select c.shop_id, 'owner'::text as role
    from public.shop_claims c
    where c.claimant_id = auth.uid()
      and c.status = 'verified'
    union
    select st.shop_id, 'staff'::text
    from public.shop_staff st
    join public.shop_claims c
      on c.shop_id = st.shop_id
     and c.claimant_id = st.invited_by
     and c.status = 'verified'
    where st.user_id = auth.uid()
      and st.status = 'active'
  )
  select distinct on (s.id)
    s.id,
    s.name,
    s.logo_object_key,
    m.role
  from mine m
  join public.shops s on s.id = m.shop_id
  where auth.uid() is not null
    and s.status = 'approved'
  order by s.id, case when m.role = 'owner' then 0 else 1 end;
$$;

-- --- Admin RPC ---
create or replace function public.admin_remove_shop_staff(p_shop_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  removed public.shop_staff;
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;

  update public.shop_staff
  set status = 'removed',
      removed_at = now(),
      removed_by = auth.uid(),
      updated_at = now()
  where shop_id = p_shop_id
    and user_id = p_user_id
    and status = 'active'
  returning * into removed;

  if removed.shop_id is null then
    raise exception 'That person is not on this cafe''s counter.';
  end if;

  perform public.admin_write_audit(
    'shop_staff.remove',
    'shop_staff',
    p_shop_id::text || ':' || p_user_id::text,
    jsonb_build_object('shop_id', p_shop_id, 'user_id', p_user_id, 'invited_by', removed.invited_by)
  );
end;
$$;

-- --- Privileges ---
revoke all on function public.staff_invite_hash(text) from public, anon, authenticated;
revoke all on function public.is_shop_staff(uuid) from public, anon;
revoke all on function public.create_staff_invite(uuid[]) from public, anon;
revoke all on function public.list_my_staff_invites() from public, anon;
revoke all on function public.revoke_staff_invite(uuid) from public, anon;
revoke all on function public.list_shop_staff() from public, anon;
revoke all on function public.remove_shop_staff(uuid, uuid) from public, anon;
revoke all on function public.accept_staff_invite(text) from public, anon;
revoke all on function public.list_my_counter_shops() from public, anon;
revoke all on function public.admin_remove_shop_staff(uuid, uuid) from public, anon;

grant execute on function public.is_shop_staff(uuid) to authenticated;
grant execute on function public.create_staff_invite(uuid[]) to authenticated;
grant execute on function public.list_my_staff_invites() to authenticated;
grant execute on function public.revoke_staff_invite(uuid) to authenticated;
grant execute on function public.list_shop_staff() to authenticated;
grant execute on function public.remove_shop_staff(uuid, uuid) to authenticated;
grant execute on function public.accept_staff_invite(text) to authenticated;
grant execute on function public.list_my_counter_shops() to authenticated;
grant execute on function public.admin_remove_shop_staff(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
