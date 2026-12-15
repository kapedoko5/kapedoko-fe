-- =========================================================
-- KapéDoko — Plan gates: analytics, gallery, stamp cards,
-- cashier seats, soft redemption cap
-- =========================================================
-- Ticket #80 (plan task T1.3, docs/plans/freemium-alignment.md).
-- Server-side enforcement of the plan limits, because the mobile
-- build is static and the client can be bypassed.
--
-- Run AFTER 20261216_plan_entitlements.sql. Also needs (latest
-- definition by filename wins):
--   analytics_shop_scope, shop_traffic_rollup, shop_traffic_hourly
--                                     20261127_shop_traffic_rollup.sql
--   shop_traffic_events + RLS policy  20261122_shop_traffic.sql
--   ad_campaign_events + RLS policy   20261127_ad_campaign_events.sql
--   shop_traffic_benchmark            20261128_shop_traffic_benchmark.sql
--   shop_favorite_counts              20261128_shop_favorites_placements.sql
--   update_owner_shop (11 args)       20261124_menu_price_budget_vibe.sql
--   update_owner_shop (10 args, stale) 20261125_placement_features.sql
--   save_owner_loyalty_card, redeem_loyalty_voucher
--                                     20261213_loyalty_rpcs.sql
--   create_staff_invite, accept_staff_invite
--                                     20261212_shop_staff.sql
--   notify()                          20261212_loyalty_notifications.sql
--   shop_limit, shop_usage, shop_has_feature, plan_effective,
--   plan_setting_int                  20261216_plan_entitlements.sql
-- Safe to re-run. Every replaced function keeps its signature,
-- return shape and grants; the bodies are copied from the files
-- above with only the gate added.
--
-- Grandfathering: gates apply to NEW writes only. Nothing here
-- deactivates, deletes or hides existing cards, staff or photos
-- (downgrade handling is ticket #81, db/20261218_*). The card count
-- already skips loyalty_cards.plan_inactive_at (shop_usage), but
-- loyalty_card_state, the counter RPCs and the public card policy do
-- not honour plan_inactive_at yet; that is left to #81.
--
-- Gates
--   Analytics (non-admins; admins are never restricted)
--     "Full" analytics = shop_has_feature 'analytics_full' OR
--     'analytics' (the placement key, so existing Partner/Sponsored
--     placements with analytics keep the full board).
--     "Basic" analytics = 'analytics_basic' (Starter) or full.
--     Basic may read shop_traffic_rollup for a window that starts no
--     earlier than 30 Manila days ago (today - 29, plus one day of
--     clock slack) and ends no later than tomorrow; any grain.
--     Everything else needs full: longer or older ranges,
--     shop_traffic_hourly, shop_traffic_benchmark, raw
--     shop_traffic_events (and the shop_traffic_daily view, which
--     reads them), featured ad events, and shop_favorite_counts
--     with p_from older than the basic window.
--     With p_shop_ids = null an owner gets only the cafes allowed
--     for that request; naming a cafe that is not allowed raises.
--   Gallery (update_owner_shop, 11 args)
--     Cap = shop_limit(shop, 'gallery_photos') (Starter 3, Pro and
--     Chain 8, at least 8 with a featured_photos placement; null =
--     no plan cap, technical ceiling 20). An owner already over the
--     cap may keep, reorder and remove photos and save other fields,
--     but cannot add a new photo until under the cap. The stale
--     10-argument overload is dropped (the client always sends
--     p_menu_price_php, so it only ever resolved to 11 args).
--   Stamp cards (save_owner_loyalty_card)
--     Per cafe the card is being ADDED to (new card, or a cafe new to
--     an existing card): shop_usage 'stamp_cards' + 1 must not exceed
--     shop_limit 'stamp_cards' (Starter 1, Pro 5, Chain null).
--     Editing a card on cafes it is already on is never blocked.
--     More than one cafe on a card needs 'multi_branch_card' on every
--     cafe the owner puts it on, when the card gains a cafe.
--     Changing the image, text color, accent color or scrim away from
--     the current values (defaults for a new card), or putting an
--     already branded card on a new cafe, needs 'card_branding'.
--     Admin saves (admin_save_loyalty_card) are not gated.
--   Cashier seats (create_staff_invite, accept_staff_invite)
--     Seats = shop_usage 'cashier_seats' (active staff under the
--     current owner + that owner's open invites for the cafe).
--     create: each cafe needs usage + 1 <= shop_limit 'cashier_seats'
--     (Starter 0, Pro 3, Chain null) and <= 50.
--     accept: the accepted invite already holds a seat; joining is
--     refused only if the cafe would end up over its limit (for
--     example after a downgrade). The existing 50-staff cap stays.
--   Redemptions (redeem_loyalty_voucher), soft
--     Never refuses. After a fresh redemption, when shop_limit
--     'monthly_redemptions' is a number: at >= limits.near_pct
--     (default 80) of it, and again at 100%, the cafe's verified
--     owner gets an 'owner' notification, once per Manila month per
--     threshold (dedupe key owner.redemptions:<shop>:<YYYY-MM>:<80|100>).
--     When the caller is the cafe's owner, the success result also
--     carries plan_redemptions {used, limit, near_pct, state}. Staff
--     never see it. Every tier seeds monthly_redemptions = null
--     today, so nothing fires until an admin sets a number.
--
-- New internal helpers (server only unless noted)
--   plan_gate_label(shop_id)          plan label for messages
--   analytics_has_full(shop_id)       full analytics for a cafe
--   analytics_has_basic(shop_id)      basic or full
--   analytics_basic_window_ok(from,to)
--   analytics_plan_scope(ids, need, from, to)
--   analytics_full_shop_ids()         [authenticated] caller's own
--                                     cafes with full analytics; used
--                                     by the RLS policies (InitPlan).
--
-- ---------------------------------------------------------
-- Rollback (one transaction): re-run, in this order, the
-- definitions from 20261127_shop_traffic_rollup.sql (rollup and
-- hourly), 20261128_shop_traffic_benchmark.sql,
-- 20261128_shop_favorites_placements.sql (shop_favorite_counts),
-- the shop_traffic_events_staff_owner_read policy from
-- 20261122_shop_traffic.sql, the ad_campaign_events_owner_featured_read
-- policy from 20261127_ad_campaign_events.sql, update_owner_shop
-- from 20261124_menu_price_budget_vibe.sql (11 args),
-- save_owner_loyalty_card and redeem_loyalty_voucher from
-- 20261213_loyalty_rpcs.sql, create_staff_invite and
-- accept_staff_invite from 20261212_shop_staff.sql; then
--   drop function if exists public.analytics_plan_scope(uuid[], text, date, date);
--   drop function if exists public.analytics_full_shop_ids();
--   drop function if exists public.analytics_basic_window_ok(date, date);
--   drop function if exists public.analytics_has_basic(uuid);
--   drop function if exists public.analytics_has_full(uuid);
--   drop function if exists public.plan_gate_label(uuid);
--   notify pgrst, 'reload schema';
-- The 10-argument update_owner_shop is not restored (nothing calls it).
-- =========================================================

-- =========================================================
-- Shared helpers
-- =========================================================

-- Plan label for user-facing messages ("Starter", "Pro", "Chain").
create or replace function public.plan_gate_label(p_shop_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select coalesce(nullif(btrim(t.label), ''), initcap(e.tier))
      from public.plan_effective(p_shop_id) e
      left join public.plan_tiers t on t.code = e.tier
    ),
    'Starter'
  );
$$;

comment on function public.plan_gate_label(uuid) is
  'Internal. Label of the cafe''s effective plan, for gate messages.';

-- =========================================================
-- Analytics
-- =========================================================

create or replace function public.analytics_has_full(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.shop_has_feature(p_shop_id, 'analytics_full')
      or public.shop_has_feature(p_shop_id, 'analytics');
$$;

comment on function public.analytics_has_full(uuid) is
  'Internal. Full analytics: plan analytics_full, or the placement/plan analytics flag.';

create or replace function public.analytics_has_basic(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.shop_has_feature(p_shop_id, 'analytics_basic')
      or public.analytics_has_full(p_shop_id);
$$;

comment on function public.analytics_has_basic(uuid) is
  'Internal. Basic analytics (last-30-day totals) or better.';

-- Basic window: starts no earlier than Manila today - 29 (a 30-day
-- range, today included) with one day of slack for device clocks,
-- and ends no later than Manila tomorrow.
create or replace function public.analytics_basic_window_ok(p_from date, p_to date)
returns boolean
language sql
stable
as $$
  select p_from is not null
     and p_to is not null
     and p_from >= (timezone('Asia/Manila', now())::date - 30)
     and p_to <= (timezone('Asia/Manila', now())::date + 1);
$$;

comment on function public.analytics_basic_window_ok(date, date) is
  'Internal. True when [p_from, p_to] fits the basic analytics window (last 30 Manila days).';

-- Plan-aware scope. Ownership comes from analytics_shop_scope (which
-- raises for anyone who is not an admin or a verified owner). Admins
-- are returned as is. For owners, p_need 'basic' is upgraded to
-- 'full' when the date range is outside the basic window.
create or replace function public.analytics_plan_scope(
  p_shop_ids uuid[],
  p_need text,
  p_from date,
  p_to date
)
returns uuid[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  scope uuid[];
  need_full boolean;
  allowed uuid[];
  denied uuid;
  label text;
begin
  if p_need is null or p_need not in ('basic', 'full') then
    raise exception 'Unknown analytics level';
  end if;

  scope := public.analytics_shop_scope(p_shop_ids);

  if public.is_admin() then
    return scope;
  end if;

  need_full := p_need = 'full' or not public.analytics_basic_window_ok(p_from, p_to);

  select coalesce(array_agg(sid), '{}'::uuid[])
    into allowed
  from unnest(scope) as sid
  where case
    when need_full then public.analytics_has_full(sid)
    else public.analytics_has_basic(sid)
  end;

  if cardinality(allowed) = cardinality(scope) then
    return scope;
  end if;
  if p_shop_ids is null and cardinality(allowed) > 0 then
    return allowed;
  end if;

  select sid into denied
  from unnest(scope) as sid
  where sid <> all (allowed)
  limit 1;
  label := public.plan_gate_label(denied);

  if need_full and public.analytics_has_basic(denied) then
    raise exception 'Your % plan includes basic analytics: totals for the last 30 days. Longer ranges, busy times, benchmarks, visit records and ad stats need full analytics on Pro.', label;
  end if;
  raise exception 'Analytics is not included in your % plan.', label;
end;
$$;

comment on function public.analytics_plan_scope(uuid[], text, date, date) is
  'Internal. analytics_shop_scope plus the plan gate: basic (last 30 days) or full analytics per cafe. Admins unrestricted.';

-- Caller's own cafes with full analytics. Used by RLS policies as an
-- InitPlan ((select ...)), so it runs once per query, not per row.
create or replace function public.analytics_full_shop_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(c.shop_id), '{}'::uuid[])
  from (
    select distinct sc.shop_id
    from public.shop_claims sc
    where sc.claimant_id = auth.uid()
      and sc.status = 'verified'
  ) c
  where auth.uid() is not null
    and public.analytics_has_full(c.shop_id);
$$;

comment on function public.analytics_full_shop_ids() is
  'Cafes the caller is verified owner of AND has full analytics for. Empty for everyone else. Backs the traffic and ad event RLS policies.';

-- --- Raw events: full analytics only ---
-- Was: is_admin() or is_shop_owner(shop_id). shop_traffic_daily is a
-- security_invoker view over this table, so it follows the same rule.
drop policy if exists shop_traffic_events_staff_owner_read on public.shop_traffic_events;
create policy shop_traffic_events_staff_owner_read
  on public.shop_traffic_events
  for select
  to authenticated
  using (
    (select public.is_admin())
    or shop_id = any ((select public.analytics_full_shop_ids())::uuid[])
  );

-- --- Featured ad events: full analytics only ---
-- Was: placement = 'featured' and shop_id is not null and
-- is_shop_owner(shop_id). The admin policy is unchanged.
drop policy if exists ad_campaign_events_owner_featured_read on public.ad_campaign_events;
create policy ad_campaign_events_owner_featured_read
  on public.ad_campaign_events
  for select
  to authenticated
  using (
    placement = 'featured'
    and shop_id is not null
    and shop_id = any ((select public.analytics_full_shop_ids())::uuid[])
  );

-- --- shop_traffic_rollup: basic window or full ---
create or replace function public.shop_traffic_rollup(
  p_from date,
  p_to date,
  p_shop_ids uuid[] default null,
  p_grain text default 'day'
)
returns table (
  shop_id uuid,
  kind text,
  surface text,
  bucket date,
  hits integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  scope uuid[];
  grain text := lower(coalesce(p_grain, 'day'));
begin
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Invalid date range';
  end if;
  if p_to - p_from > 399 then
    raise exception 'Date range is too long';
  end if;
  if grain not in ('day', 'week', 'month') then
    raise exception 'Unknown grain';
  end if;

  scope := public.analytics_plan_scope(p_shop_ids, 'basic', p_from, p_to);

  return query
  select
    e.shop_id,
    e.kind,
    e.surface,
    date_trunc(grain, timezone('Asia/Manila', e.created_at))::date,
    count(*)::integer
  from public.shop_traffic_events e
  where e.created_at >= (p_from::timestamp at time zone 'Asia/Manila')
    and e.created_at < ((p_to + 1)::timestamp at time zone 'Asia/Manila')
    and (scope is null or e.shop_id = any (scope))
  group by 1, 2, 3, 4
  order by 1, 2, 3, 4;
end;
$$;

comment on function public.shop_traffic_rollup(date, date, uuid[], text) is
  'Manila-bucketed café traffic counts (grain day, week, or month; week starts Monday). Admin: any cafe. Owner: cafes they manage; basic analytics (Starter) only within the last 30 days, longer or older ranges need full analytics.';

revoke all on function public.shop_traffic_rollup(date, date, uuid[], text) from public, anon;
grant execute on function public.shop_traffic_rollup(date, date, uuid[], text) to authenticated;

-- --- shop_traffic_hourly: full only ---
create or replace function public.shop_traffic_hourly(
  p_from date,
  p_to date,
  p_shop_ids uuid[] default null
)
returns table (
  kind text,
  dow smallint,
  hour smallint,
  hits integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  scope uuid[];
begin
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Invalid date range';
  end if;
  if p_to - p_from > 399 then
    raise exception 'Date range is too long';
  end if;

  scope := public.analytics_plan_scope(p_shop_ids, 'full', p_from, p_to);

  -- dow: 0 = Sunday .. 6 = Saturday (same as JavaScript getDay), Manila time.
  return query
  select
    e.kind,
    extract(dow from timezone('Asia/Manila', e.created_at))::smallint,
    extract(hour from timezone('Asia/Manila', e.created_at))::smallint,
    count(*)::integer
  from public.shop_traffic_events e
  where e.created_at >= (p_from::timestamp at time zone 'Asia/Manila')
    and e.created_at < ((p_to + 1)::timestamp at time zone 'Asia/Manila')
    and (scope is null or e.shop_id = any (scope))
  group by 1, 2, 3
  order by 1, 2, 3;
end;
$$;

comment on function public.shop_traffic_hourly(date, date, uuid[]) is
  'Hour-of-week café traffic (Manila time), summed over the cafes the caller may read. Owners need full analytics.';

revoke all on function public.shop_traffic_hourly(date, date, uuid[]) from public, anon;
grant execute on function public.shop_traffic_hourly(date, date, uuid[]) to authenticated;

-- --- shop_traffic_benchmark: full only ---
create or replace function public.shop_traffic_benchmark(
  p_shop_id uuid,
  p_from date,
  p_to date
)
returns table (
  scope text,
  label text,
  ctr_cafes integer,
  own_ctr numeric,
  ctr_median numeric,
  ctr_percentile numeric,
  action_cafes integer,
  own_action_rate numeric,
  action_rate_median numeric,
  action_rate_percentile numeric
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  min_group constant integer := 5;
  min_impressions constant integer := 20;
  min_visits constant integer := 5;
  radius_km constant double precision := 8;
begin
  if auth.uid() is null then
    raise exception 'Not allowed';
  end if;
  if p_shop_id is null then
    raise exception 'Cafe is required';
  end if;
  if not (public.is_admin() or public.is_shop_owner(p_shop_id)) then
    raise exception 'Not allowed';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Invalid date range';
  end if;
  if p_to - p_from > 399 then
    raise exception 'Date range is too long';
  end if;
  if not public.is_admin() and not public.analytics_has_full(p_shop_id) then
    raise exception 'Benchmarks need full analytics on Pro. Your % plan includes basic analytics.', public.plan_gate_label(p_shop_id);
  end if;

  return query
  with stats as (
    select
      s.id as shop_id,
      s.latitude::double precision as lat,
      s.longitude::double precision as lng,
      count(e.id) filter (where e.kind = 'card_impression') as imp,
      count(e.id) filter (where e.kind = 'card_click') as clk,
      count(e.id) filter (where e.kind = 'detail_view') as vis,
      count(e.id) filter (
        where e.kind in ('navigate', 'call', 'photo_view', 'poster_view')
      ) as act
    from public.shops s
    left join public.shop_traffic_events e
      on e.shop_id = s.id
      and e.created_at >= (p_from::timestamp at time zone 'Asia/Manila')
      and e.created_at < ((p_to + 1)::timestamp at time zone 'Asia/Manila')
    where s.status = 'approved'
    group by s.id, s.latitude, s.longitude
  ),
  metrics as (
    select
      st.shop_id,
      st.lat,
      st.lng,
      case when st.imp >= min_impressions then st.clk::double precision / st.imp end as ctr,
      case when st.vis >= min_visits then st.act::double precision / st.vis end as arate
    from stats st
  ),
  me as (
    select m.shop_id, m.lat, m.lng, m.ctr, m.arate
    from metrics m
    where m.shop_id = p_shop_id
  ),
  members as (
    select 'network'::text as scope, m.shop_id, m.ctr, m.arate
    from metrics m
    union all
    select 'vibe'::text, m.shop_id, m.ctr, m.arate
    from metrics m
    where exists (
      select 1
      from public.shop_vibe_tags mine
      join public.shop_vibe_tags theirs on theirs.tag_id = mine.tag_id
      where mine.shop_id = p_shop_id
        and theirs.shop_id = m.shop_id
    )
    union all
    select 'city'::text, m.shop_id, m.ctr, m.arate
    from metrics m, me
    where public.shop_traffic_distance_km(me.lat, me.lng, m.lat, m.lng) <= radius_km
  ),
  agg as (
    select
      mem.scope,
      count(*) filter (where mem.ctr is not null) as ctr_n,
      (percentile_cont(0.5) within group (order by mem.ctr)) as ctr_med,
      count(*) filter (where mem.ctr is not null and mem.shop_id <> p_shop_id and mem.ctr < me.ctr) as ctr_lower,
      count(*) filter (where mem.ctr is not null and mem.shop_id <> p_shop_id and mem.ctr = me.ctr) as ctr_tied,
      count(*) filter (where mem.arate is not null) as ar_n,
      (percentile_cont(0.5) within group (order by mem.arate)) as ar_med,
      count(*) filter (where mem.arate is not null and mem.shop_id <> p_shop_id and mem.arate < me.arate) as ar_lower,
      count(*) filter (where mem.arate is not null and mem.shop_id <> p_shop_id and mem.arate = me.arate) as ar_tied,
      max(me.ctr) as own_ctr,
      max(me.arate) as own_arate
    from members mem
    cross join me
    group by mem.scope
  )
  select
    a.scope,
    case a.scope
      when 'network' then 'All cafes'
      when 'vibe' then 'Similar vibe'
      else 'Nearby'
    end,
    case when a.ctr_n >= min_group and a.own_ctr is not null then a.ctr_n::integer end,
    case when a.ctr_n >= min_group and a.own_ctr is not null then round(a.own_ctr::numeric, 4) end,
    case when a.ctr_n >= min_group and a.own_ctr is not null then round(a.ctr_med::numeric, 4) end,
    case when a.ctr_n >= min_group and a.own_ctr is not null
      then round(((a.ctr_lower + 0.5 * a.ctr_tied) / (a.ctr_n - 1))::numeric, 4)
    end,
    case when a.ar_n >= min_group and a.own_arate is not null then a.ar_n::integer end,
    case when a.ar_n >= min_group and a.own_arate is not null then round(a.own_arate::numeric, 4) end,
    case when a.ar_n >= min_group and a.own_arate is not null then round(a.ar_med::numeric, 4) end,
    case when a.ar_n >= min_group and a.own_arate is not null
      then round(((a.ar_lower + 0.5 * a.ar_tied) / (a.ar_n - 1))::numeric, 4)
    end
  from agg a
  where (a.ctr_n >= min_group and a.own_ctr is not null)
     or (a.ar_n >= min_group and a.own_arate is not null)
  order by case a.scope when 'network' then 1 when 'vibe' then 2 else 3 end;
end;
$$;

comment on function public.shop_traffic_benchmark(uuid, date, date) is
  'Peer percentiles for card CTR and action rate (network, similar vibe, nearby). Groups under 5 qualifying cafes are never returned. Owner: own cafe only, with full analytics. Admin: any.';

revoke all on function public.shop_traffic_benchmark(uuid, date, date) from public, anon;
grant execute on function public.shop_traffic_benchmark(uuid, date, date) to authenticated;

-- --- shop_favorite_counts: totals are basic; "gained since" older
-- than the basic window needs full ---
create or replace function public.shop_favorite_counts(
  p_shop_ids uuid[] default null,
  p_from date default null
)
returns table (
  shop_id uuid,
  total integer,
  gained integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  scope uuid[];
  since timestamptz;
  manila_today date := timezone('Asia/Manila', now())::date;
begin
  scope := public.analytics_plan_scope(
    p_shop_ids,
    'basic',
    coalesce(p_from, manila_today),
    manila_today
  );
  since := case
    when p_from is null then null
    else p_from::timestamp at time zone 'Asia/Manila'
  end;

  -- "gained" counts saves made since p_from that are still saved
  -- (an unsaved café removes the row, so it cannot be counted).
  return query
  select
    f.shop_id,
    count(*)::integer,
    (count(*) filter (where since is not null and f.created_at >= since))::integer
  from public.favorites f
  where scope is null or f.shop_id = any (scope)
  group by f.shop_id
  order by 2 desc;
end;
$$;

comment on function public.shop_favorite_counts(uuid[], date) is
  'Aggregate favorite counts per cafe (total and saved since p_from, Manila). No user ids. Admin: any. Owner: cafes they manage; p_from older than 30 days needs full analytics.';

revoke all on function public.shop_favorite_counts(uuid[], date) from public, anon;
grant execute on function public.shop_favorite_counts(uuid[], date) to authenticated;

-- =========================================================
-- Gallery: one update_owner_shop
-- =========================================================

-- Stale overload from 20261125_placement_features.sql. The client
-- (useShopOwnership.updateOwnedShop) always sends p_menu_price_php,
-- so PostgREST only ever resolved the 11-argument version.
drop function if exists public.update_owner_shop(uuid, text, text, double precision, double precision, jsonb, text, text, text[], uuid[]);

create or replace function public.update_owner_shop(
  p_shop_id uuid,
  p_name text,
  p_address text,
  p_latitude double precision,
  p_longitude double precision,
  p_hours jsonb,
  p_contact_number text default null,
  p_logo_object_key text default null,
  p_gallery_object_keys text[] default null,
  p_vibe_tag_ids uuid[] default null,
  p_menu_price_php integer default null
)
returns public.shops
language plpgsql
security definer
set search_path = public
as $$
declare
  updated public.shops;
  current_row public.shops;
  clean_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  clean_address text := btrim(regexp_replace(coalesce(p_address, ''), '\s+', ' ', 'g'));
  clean_phone text := nullif(btrim(coalesce(p_contact_number, '')), '');
  clean_keys text[];
  expected_prefix text;
  existing_keys text[];
  gallery_limit integer;
  gallery_ceiling constant integer := 20;
  adds_photo boolean;
begin
  if auth.uid() is null then
    raise exception 'Sign in to edit this cafe.';
  end if;
  if not public.is_shop_owner(p_shop_id) then
    raise exception 'You can only edit cafes you manage.';
  end if;
  if char_length(clean_name) < 2 or char_length(clean_name) > 80 then
    raise exception 'Check the cafe name and try again.';
  end if;
  if char_length(clean_address) < 8 or char_length(clean_address) > 200 then
    raise exception 'Check the cafe address and try again.';
  end if;
  if p_latitude is null or p_longitude is null
     or p_latitude < -90 or p_latitude > 90
     or p_longitude < -180 or p_longitude > 180 then
    raise exception 'Pin the cafe on the map.';
  end if;
  if not public.is_valid_shop_hours(p_hours) then
    raise exception 'Check the opening hours and try again.';
  end if;
  if p_menu_price_php is not null and (p_menu_price_php < 1 or p_menu_price_php > 99999) then
    raise exception 'Use a peso amount from 1 to 99,999.';
  end if;

  select * into current_row from public.shops where id = p_shop_id;
  if current_row.id is null then
    raise exception 'Cafe was not found';
  end if;

  expected_prefix := 'shop-photos/' || auth.uid()::text || '/';
  existing_keys := coalesce(current_row.gallery_object_keys, '{}'::text[]);
  if p_gallery_object_keys is null then
    clean_keys := existing_keys;
  else
    select coalesce(array_agg(k), '{}'::text[])
      into clean_keys
    from (
      select distinct btrim(k) as k
      from unnest(p_gallery_object_keys) as k
      where btrim(coalesce(k, '')) <> ''
    ) as keys;

    if cardinality(clean_keys) > gallery_ceiling then
      raise exception 'Keep featured photos to %.', gallery_ceiling;
    end if;

    -- Plan cap, new writes only: an owner already over the cap may
    -- keep, reorder and remove photos, but not add one.
    gallery_limit := public.shop_limit(p_shop_id, 'gallery_photos');
    if gallery_limit is not null and cardinality(clean_keys) > gallery_limit then
      select exists (
        select 1 from unnest(clean_keys) as k where k <> all (existing_keys)
      ) into adds_photo;
      if adds_photo then
        if cardinality(existing_keys) >= gallery_limit then
          raise exception 'Your % plan allows up to % featured photos. You can keep or remove the photos you have, but not add new ones until you are under the limit.',
            public.plan_gate_label(p_shop_id), gallery_limit;
        end if;
        raise exception 'Your % plan allows up to % featured photos.',
          public.plan_gate_label(p_shop_id), gallery_limit;
      end if;
    end if;

    if exists (
      select 1
      from unnest(clean_keys) as k
      where not public.shop_media_key_ok(k)
         or (
           k not like expected_prefix || '%'
           and not exists (
             select 1
             from unnest(coalesce(current_row.gallery_object_keys, '{}'::text[])) as existing
             where existing = k
           )
         )
    ) then
      raise exception 'Featured photo key is invalid';
    end if;
  end if;

  update public.shops
  set
    name = clean_name,
    address = clean_address,
    latitude = p_latitude,
    longitude = p_longitude,
    hours = p_hours,
    contact_number = clean_phone,
    logo_object_key = coalesce(nullif(p_logo_object_key, ''), logo_object_key),
    gallery_object_keys = clean_keys,
    menu_price_php = p_menu_price_php
  where id = p_shop_id
    and status = 'approved'::public.shop_status
  returning * into updated;

  if updated.id is null then
    raise exception 'Cafe was not found';
  end if;

  if p_vibe_tag_ids is not null then
    perform public.replace_shop_vibe_tags(p_shop_id, p_vibe_tag_ids);
  end if;

  perform public.sync_budget_friendly_vibe(p_shop_id);

  perform public.admin_write_audit(
    'shop.owner_update',
    'shop',
    updated.id::text,
    jsonb_build_object('name', updated.name, 'menu_price_php', updated.menu_price_php)
  );
  return updated;
end;
$$;

comment on function public.update_owner_shop(uuid, text, text, double precision, double precision, jsonb, text, text, text[], uuid[], integer) is
  'Verified owner edits a cafe. Gallery capped at shop_limit(gallery_photos) for new photos; photos already over the cap are kept.';

revoke all on function public.update_owner_shop(uuid, text, text, double precision, double precision, jsonb, text, text, text[], uuid[], integer) from public, anon;
grant execute on function public.update_owner_shop(uuid, text, text, double precision, double precision, jsonb, text, text, text[], uuid[], integer) to authenticated;

-- =========================================================
-- Stamp cards
-- =========================================================

create or replace function public.save_owner_loyalty_card(
  p_card jsonb,
  p_rewards jsonb,
  p_shop_ids uuid[],
  p_all_cafes boolean default false
)
returns public.loyalty_cards
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  owned uuid[];
  requested uuid[];
  desired uuid[];
  v_card_id uuid;
  existing public.loyalty_cards;
  -- Plan gates
  on_card uuid[] := '{}';
  new_shops uuid[];
  final_count integer;
  base_background text;
  base_text text;
  base_accent text;
  base_scrim boolean;
  v_background text;
  v_text text;
  v_accent text;
  v_scrim boolean;
  branding_changed boolean;
  branded boolean;
  gate_shop uuid;
  card_limit integer;
  card_usage integer;
begin
  if uid is null then
    raise exception 'Sign in to make a stamp card.';
  end if;
  perform set_config('app.loyalty_rpc', 'on', true);
  perform set_config('app.loyalty_force', 'off', true);

  select array(
    select c.shop_id
    from public.shop_claims c
    join public.shops s on s.id = c.shop_id
    where c.claimant_id = uid
      and c.status = 'verified'
      and s.status = 'approved'
  ) into owned;

  if coalesce(cardinality(owned), 0) = 0 then
    raise exception 'Stamp cards need an approved cafe you manage.';
  end if;

  if coalesce(p_all_cafes, false) then
    desired := owned;
  else
    select array(
      select distinct sid from unnest(coalesce(p_shop_ids, '{}'::uuid[])) as sid where sid is not null
    ) into requested;
    if coalesce(cardinality(requested), 0) = 0 then
      raise exception 'Choose at least one cafe.';
    end if;
    if cardinality(requested) > 200 then
      raise exception 'Choose at most 200 cafes.';
    end if;
    if exists (select 1 from unnest(requested) as sid where sid <> all (owned)) then
      raise exception 'You can only add approved cafes you manage.';
    end if;
    desired := requested;
  end if;

  if p_card is not null and nullif(p_card ->> 'id', '') is not null then
    begin
      v_card_id := (p_card ->> 'id')::uuid;
    exception when others then
      raise exception 'Card was not found';
    end;
    select * into existing from public.loyalty_cards where id = v_card_id;
    if existing.id is null or not public.loyalty_owner_can_edit(v_card_id) then
      raise exception 'Card was not found';
    end if;
    if existing.cancelled_at is not null or existing.ends_at <= now() then
      raise exception 'This card has ended. Make a new card instead.';
    end if;
  end if;

  -- --- Plan gates (new writes only) ---
  if existing.id is not null then
    select coalesce(array_agg(cs.shop_id), '{}'::uuid[])
      into on_card
    from public.loyalty_card_shops cs
    where cs.card_id = existing.id;
  end if;

  -- Cafes this save adds the card to, in a fixed order (lock order).
  select coalesce(array_agg(sid order by sid), '{}'::uuid[])
    into new_shops
  from (select distinct sid from unnest(desired) as sid) d
  where sid <> all (on_card);

  -- Cafes on the card after the save: cafes the caller does not own
  -- are left untouched by loyalty_save_card_core.
  select count(distinct sid)::integer
    into final_count
  from (
    select sid from unnest(desired) as sid
    union all
    select sid from unnest(on_card) as sid where sid <> all (owned)
  ) f;

  -- Multi-cafe cards (Chain).
  if final_count > 1 and cardinality(new_shops) > 0 then
    select sid into gate_shop
    from unnest(desired) as sid
    where not public.shop_has_feature(sid, 'multi_branch_card')
    order by sid
    limit 1;
    if gate_shop is not null then
      raise exception 'Sharing one stamp card across cafes needs the Chain plan. % is on the % plan.',
        (select s.name from public.shops s where s.id = gate_shop),
        public.plan_gate_label(gate_shop);
    end if;
  end if;

  -- Branding (Pro). Baseline: the card as it is, or the defaults.
  base_background := existing.background_key;
  base_text := upper(coalesce(existing.text_hex, '#FFFFFF'));
  base_accent := upper(coalesce(existing.accent_hex, '#D9793B'));
  base_scrim := coalesce(existing.scrim, false);

  v_background := case
    when p_card ? 'background_key' then p_card ->> 'background_key'
    else existing.background_key
  end;
  v_background := nullif(btrim(coalesce(v_background, '')), '');
  v_text := upper(btrim(coalesce(p_card ->> 'text_hex', existing.text_hex, '#FFFFFF')));
  v_accent := upper(btrim(coalesce(p_card ->> 'accent_hex', existing.accent_hex, '#D9793B')));
  begin
    v_scrim := coalesce((p_card ->> 'scrim')::boolean, existing.scrim, false);
  exception when others then
    -- Junk input; loyalty_save_card_core raises the real error.
    v_scrim := base_scrim;
  end;

  branding_changed := v_background is distinct from base_background
    or v_text is distinct from base_text
    or v_accent is distinct from base_accent
    or v_scrim is distinct from base_scrim;
  branded := v_background is not null
    or v_text <> '#FFFFFF'
    or v_accent <> '#D9793B'
    or v_scrim;

  if branding_changed or (branded and cardinality(new_shops) > 0) then
    select sid into gate_shop
    from unnest(case when branding_changed then desired else new_shops end) as sid
    where not public.shop_has_feature(sid, 'card_branding')
    order by sid
    limit 1;
    if gate_shop is not null then
      raise exception 'Custom card branding (image and colors) needs the Pro plan. % is on the % plan.',
        (select s.name from public.shops s where s.id = gate_shop),
        public.plan_gate_label(gate_shop);
    end if;
  end if;

  -- Active card count per cafe the card is added to. The lock makes
  -- two saves for the same cafe take turns.
  foreach gate_shop in array new_shops
  loop
    perform pg_advisory_xact_lock(hashtextextended('plan_gate:stamp_cards:' || gate_shop::text, 0));
    card_limit := public.shop_limit(gate_shop, 'stamp_cards');
    if card_limit is not null then
      card_usage := public.shop_usage(gate_shop, 'stamp_cards');
      if card_usage + 1 > card_limit then
        raise exception 'Your % plan allows % active stamp card% at %. End a card or upgrade to add another.',
          public.plan_gate_label(gate_shop),
          card_limit,
          case when card_limit = 1 then '' else 's' end,
          (select s.name from public.shops s where s.id = gate_shop);
      end if;
    end if;
  end loop;

  return public.loyalty_save_card_core(
    p_card - 'enabled',
    p_rewards,
    desired,
    owned,
    uid,
    false
  );
end;
$$;

comment on function public.save_owner_loyalty_card(jsonb, jsonb, uuid[], boolean) is
  'Owner create/update of a stamp card. Server resolves p_all_cafes and filters p_shop_ids through ownership. Lock rule applies once customers join. Plan gates on new writes: active cards per cafe (stamp_cards), branding (card_branding), more than one cafe (multi_branch_card).';

revoke all on function public.save_owner_loyalty_card(jsonb, jsonb, uuid[], boolean) from public, anon;
grant execute on function public.save_owner_loyalty_card(jsonb, jsonb, uuid[], boolean) to authenticated;

-- =========================================================
-- Cashier seats
-- =========================================================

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
  -- Plan gate
  gate_shop uuid;
  seat_limit integer;
  seat_usage integer;
  hard_cap constant integer := 50;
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

  -- An open invite holds one seat on every cafe it lists.
  foreach gate_shop in array array(select sid from unnest(shop_ids) as sid order by sid)
  loop
    perform pg_advisory_xact_lock(hashtextextended('plan_gate:cashier_seats:' || gate_shop::text, 0));
    seat_usage := public.shop_usage(gate_shop, 'cashier_seats');
    seat_limit := public.shop_limit(gate_shop, 'cashier_seats');
    if seat_limit is not null and seat_usage + 1 > seat_limit then
      if seat_limit = 0 then
        raise exception 'Your % plan does not include cashier seats at %. Upgrade to Pro to invite counter staff.',
          public.plan_gate_label(gate_shop),
          (select s.name from public.shops s where s.id = gate_shop);
      end if;
      raise exception '% is using all % cashier seats on the % plan. Remove a staff member or revoke an open invite first.',
        (select s.name from public.shops s where s.id = gate_shop),
        seat_limit,
        public.plan_gate_label(gate_shop);
    end if;
    if seat_usage + 1 > hard_cap then
      raise exception '% already has 50 counter staff and open invites. Remove someone or revoke an invite first.',
        (select s.name from public.shops s where s.id = gate_shop);
    end if;
  end loop;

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
  'Owner only. Single-use 7-day invite for approved cafes the caller manages. Each cafe needs a free cashier seat (shop_limit cashier_seats, hard cap 50; an open invite holds a seat). Returns {id, token, shop_ids, expires_at}; token is shown once.';

revoke all on function public.create_staff_invite(uuid[]) from public, anon;
grant execute on function public.create_staff_invite(uuid[]) to authenticated;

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
  -- Plan gate
  gate_shop uuid;
  seat_limit integer;
  seat_usage integer;
  seated boolean;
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

  -- Plan seats. This open invite is already counted in shop_usage
  -- (it was checked when it was made), so accepting swaps the
  -- invite's seat for the person's seat. Refused only when the cafe
  -- would end up over its limit, e.g. after a downgrade.
  foreach gate_shop in array array(select sid from unnest(joinable) as sid order by sid)
  loop
    perform pg_advisory_xact_lock(hashtextextended('plan_gate:cashier_seats:' || gate_shop::text, 0));
    seat_limit := public.shop_limit(gate_shop, 'cashier_seats');
    if seat_limit is not null then
      seat_usage := public.shop_usage(gate_shop, 'cashier_seats');
      select exists (
        select 1 from public.shop_staff st
        where st.shop_id = gate_shop
          and st.user_id = uid
          and st.status = 'active'
          and st.invited_by = invite.created_by
      ) into seated;
      -- Minus this invite's seat, plus the person's seat if new.
      if not seated then
        seat_usage := seat_usage + 1;
      end if;
      if seat_usage - 1 > seat_limit then
        raise exception '% has no free cashier seats on its % plan. Ask the owner to free a seat or upgrade.',
          (select s.name from public.shops s where s.id = gate_shop),
          public.plan_gate_label(gate_shop);
      end if;
    end if;
  end loop;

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
  'Signed-in non-admin joins the counter of every cafe on the invite that the inviter still owns. Single use. Refused if a cafe has 50 staff or would go over its plan''s cashier seats. Returns {shop_ids, shop_names}.';

revoke all on function public.accept_staff_invite(text) from public, anon;
grant execute on function public.accept_staff_invite(text) to authenticated;

-- =========================================================
-- Soft redemption cap
-- =========================================================

create or replace function public.redeem_loyalty_voucher(p_token_or_code text, p_shop_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  resolved record;
  v public.loyalty_vouchers;
  enr public.loyalty_enrollments;
  card public.loyalty_cards;
  shop_name text;
  redeemed_shop text;
  -- Soft cap
  cap integer;
  used integer;
  near_pct integer;
  cap_state text;
  owner_uid uuid;
  plan_label text;
  month_key text;
  plan_note jsonb;
begin
  if uid is null then
    raise exception 'Sign in to use the counter.';
  end if;
  if p_shop_id is null or not public.is_shop_staff(p_shop_id) then
    raise exception 'You are not on the counter for this cafe.';
  end if;
  select s.name into shop_name from public.shops s where s.id = p_shop_id and s.status = 'approved';
  if shop_name is null then
    raise exception 'This cafe is not listed right now.';
  end if;
  perform set_config('app.loyalty_rpc', 'on', true);
  perform public.loyalty_throttle_hit(public.loyalty_payload_is_guessable(p_token_or_code), false);

  select * into resolved from public.loyalty_resolve_payload(p_token_or_code);
  if resolved.kind = 'voucher' then
    select * into v from public.loyalty_vouchers where id = resolved.voucher_id;
    select * into enr from public.loyalty_enrollments where id = v.enrollment_id;
    select * into card from public.loyalty_cards where id = enr.card_id;
  end if;

  -- Unknown code, a card code, or another cafe's voucher: one answer
  -- with nothing in it (returned, not raised, so the throttle hit is
  -- kept).
  if v.id is null or not exists (
    select 1 from public.loyalty_card_shops cs
    where cs.card_id = card.id and cs.shop_id = p_shop_id
  ) then
    perform public.loyalty_throttle_hit(false, true);
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if public.loyalty_payload_is_guessable(p_token_or_code) then
    perform public.loyalty_throttle_hit(false, true);
  end if;
  if enr.customer_id = uid then
    return jsonb_build_object('ok', false, 'reason', 'own_voucher', 'voucher_id', v.id);
  end if;

  -- Same lock as add/undo, taken before the voucher row: undo checks
  -- "no voucher from this batch redeemed" under this lock, so it can't
  -- race a redemption.
  perform public.loyalty_lock_enrollment(enr.id);

  -- The one write. Two cashiers at once: exactly one row matches.
  update public.loyalty_vouchers
  set status = 'redeemed',
      redeemed_at = now(),
      redeemed_by = uid,
      redeemed_shop_id = p_shop_id
  where id = v.id
    and status = 'issued'
    and expires_at > now()
  returning * into v;

  if not found then
    select * into v from public.loyalty_vouchers where id = resolved.voucher_id;
    select s.name into redeemed_shop from public.shops s where s.id = v.redeemed_shop_id;
    -- Same cashier, same cafe, seconds ago: a double tap, not a second use.
    if v.status = 'redeemed'
       and v.redeemed_by = uid
       and v.redeemed_shop_id = p_shop_id
       and v.redeemed_at > now() - interval '30 seconds' then
      return jsonb_build_object(
        'ok', true,
        'replayed', true,
        'voucher_id', v.id,
        'title', v.title_snapshot,
        'details', v.details_snapshot,
        'customer_name', public.loyalty_customer_label(enr.customer_id),
        'card_name', card.name,
        'redeemed_at', v.redeemed_at,
        'shop_id', p_shop_id,
        'shop_name', shop_name
      );
    end if;
    return jsonb_build_object(
      'ok', false,
      'reason', case
        when v.status = 'redeemed' then 'redeemed'
        when v.status = 'void' then 'void'
        else 'expired'
      end,
      'voucher_id', v.id,
      'title', v.title_snapshot,
      'expires_at', v.expires_at,
      'redeemed_at', v.redeemed_at,
      'redeemed_shop_name', redeemed_shop
    );
  end if;

  begin
    perform public.notify(
      enr.customer_id,
      'loyalty.voucher_redeemed',
      'loyalty',
      'Enjoy your ' || v.title_snapshot,
      'Your ' || card.name || ' voucher was used at ' || shop_name || '.',
      '/app/wallet',
      jsonb_build_object('enrollment_id', enr.id, 'card_id', card.id, 'voucher_id', v.id, 'shop_id', p_shop_id),
      'loyalty.redeemed:' || v.id
    );
  exception when others then
    raise warning 'redeem_loyalty_voucher notify failed: %', sqlerrm;
  end;

  -- Soft redemption cap: never refuses, best effort, after the write.
  -- Usage includes this redemption (same transaction).
  begin
    cap := public.shop_limit(p_shop_id, 'monthly_redemptions');
    if cap is not null then
      used := public.shop_usage(p_shop_id, 'monthly_redemptions');
      near_pct := public.plan_setting_int('limits', 'near_pct', 80);
      cap_state := case
        when used >= cap then 'reached'
        when used::bigint * 100 >= cap::bigint * near_pct then 'near'
        else 'ok'
      end;

      if cap_state <> 'ok' then
        select c.claimant_id into owner_uid
        from public.shop_claims c
        where c.shop_id = p_shop_id
          and c.status = 'verified'
        limit 1;
        plan_label := public.plan_gate_label(p_shop_id);
        month_key := to_char(timezone('Asia/Manila', now()), 'YYYY-MM');

        if cap_state = 'reached' then
          perform public.notify(
            owner_uid,
            'owner.redemptions_limit_reached',
            'owner',
            shop_name || ' reached its monthly redemptions',
            shop_name || ' has used ' || used || ' of the ' || cap
              || ' stamp card redemptions included this month on the ' || plan_label
              || ' plan. Customers can still use every reward they earn. Upgrade for more room.',
            '/owner/stamp-cards',
            jsonb_build_object('shop_id', p_shop_id, 'used', used, 'limit', cap, 'month', month_key, 'threshold', 100),
            'owner.redemptions:' || p_shop_id || ':' || month_key || ':100'
          );
        else
          perform public.notify(
            owner_uid,
            'owner.redemptions_near_limit',
            'owner',
            shop_name || ' is near its monthly redemptions',
            shop_name || ' has used ' || used || ' of the ' || cap
              || ' stamp card redemptions included this month on the ' || plan_label
              || ' plan. Customers can still use every reward they earn.',
            '/owner/stamp-cards',
            jsonb_build_object('shop_id', p_shop_id, 'used', used, 'limit', cap, 'month', month_key, 'threshold', near_pct),
            'owner.redemptions:' || p_shop_id || ':' || month_key || ':' || near_pct
          );
        end if;
      end if;

      -- Owner-only meter for the counter; staff never see plan data.
      if public.is_shop_owner(p_shop_id) then
        plan_note := jsonb_build_object(
          'used', used,
          'limit', cap,
          'near_pct', near_pct,
          'state', cap_state
        );
      end if;
    end if;
  exception when others then
    raise warning 'redeem_loyalty_voucher plan usage failed: %', sqlerrm;
    plan_note := null;
  end;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'voucher_id', v.id,
    'title', v.title_snapshot,
    'details', v.details_snapshot,
    'customer_name', public.loyalty_customer_label(enr.customer_id),
    'card_name', card.name,
    'redeemed_at', v.redeemed_at,
    'shop_id', p_shop_id,
    'shop_name', shop_name
  ) || case
    when plan_note is null then '{}'::jsonb
    else jsonb_build_object('plan_redemptions', plan_note)
  end;
end;
$$;

comment on function public.redeem_loyalty_voucher(text, uuid) is
  'Counter. Single atomic UPDATE under the enrollment lock; a voucher redeems once. Returns {ok:false, reason: not_found|own_voucher|redeemed|void|expired} instead of raising for voucher-state problems; another cafe''s voucher is not_found. Throttled per user. Soft plan cap: never refuses; notifies the owner at limits.near_pct and 100% of monthly_redemptions (once per Manila month each) and adds plan_redemptions {used, limit, near_pct, state} to the success result for the owner only.';

revoke all on function public.redeem_loyalty_voucher(text, uuid) from public, anon;
grant execute on function public.redeem_loyalty_voucher(text, uuid) to authenticated;

-- =========================================================
-- Privileges for the new helpers
-- =========================================================
revoke all on function public.plan_gate_label(uuid) from public, anon, authenticated;
revoke all on function public.analytics_has_full(uuid) from public, anon, authenticated;
revoke all on function public.analytics_has_basic(uuid) from public, anon, authenticated;
revoke all on function public.analytics_basic_window_ok(date, date) from public, anon, authenticated;
revoke all on function public.analytics_plan_scope(uuid[], text, date, date) from public, anon, authenticated;

-- Evaluated by RLS as the querying role, so authenticated needs it.
-- Returns only the caller's own cafe ids.
revoke all on function public.analytics_full_shop_ids() from public, anon;
grant execute on function public.analytics_full_shop_ids() to authenticated;

notify pgrst, 'reload schema';
