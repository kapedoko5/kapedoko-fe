-- =========================================================
-- KapéDoko — Plan entitlements: plan, limits, usage, features
-- =========================================================
-- Ticket #79 (plan task T1.2, docs/plans/freemium-alignment.md).
-- Read side only: no gate is added to any existing write RPC here
-- (that is T1.3). The one behaviour change for existing callers is
-- shop_has_feature, which now also says yes when the cafe's plan
-- grants the feature, and the map pin, which now also shows the
-- plan's Pro pin.
--
-- Run AFTER 20261215_plan_subscriptions_pioneer.sql. Also needs:
--   is_admin()                       20260928_favorites_profiles_moderation.sql
--   shops, shop_claims, is_shop_owner 20260930_cafe_owners_catalog.sql
--   shop_placements, shop_marker_tiers 20260909_shop_placements.sql
--   shop_placements.features         20261125_placement_features.sql
--   shop_has_feature (last version)  20261126_placement_theme.sql
--   loyalty_cards / _card_shops / _vouchers 20261212_loyalty_cards.sql
--   shop_staff, shop_staff_invites   20261212_shop_staff.sql
-- Safe to re-run.
--
-- Rules
--   * A subscription covers a cafe only through owner_subscription_shops
--     AND only while the subscription's owner_id is that cafe's
--     verified owner (shop_claims.status = 'verified'), the same rule
--     shop_staff uses. A transfer or removed claim ends coverage on
--     the next read; nothing has to be cleaned up.
--   * State comes from the dates, read at call time:
--       cancelled  status = 'cancelled'                 -> not in force
--       scheduled  now < starts_at                      -> not in force
--       active     starts_at <= now < ends_at (or no ends_at)
--       grace      ends_at <= now < grace_until         -> still the paid
--                  tier, flagged in_grace
--       expired    after grace_until                    -> not in force
--     grace_until null means ends_at + program_settings.limits.grace_days
--     (default 7). Set grace_until = ends_at for no grace.
--   * A cafe with no subscription in force is Starter (implicit).
--   * Several subscriptions on one cafe: active beats grace, then the
--     higher tier (plan_tiers.sort_order), then the later ends_at
--     (open-ended first).
--   * Chain is never automatic. A cafe is Chain only when its
--     subscription tier is 'chain'. owner_cafe_count and the chain
--     block in my_owner_plan tell the UI whether an owner qualifies
--     (program_settings.chain.min_cafes, default 3).
--
-- Functions (API grants in brackets)
--   shop_plan(shop_id)             effective tier + state       [authenticated: owner, admin]
--   shop_limit(shop_id, key)       cap, null = unlimited        [server only]
--   shop_usage(shop_id, key)       usage, computed on read      [server only]
--   owner_cafe_count(owner_id)     verified approved cafes      [authenticated: self, admin]
--   my_owner_plan()                caller's plan summary        [authenticated]
--   get_plan_catalog()             public tier catalog          [anon, authenticated]
--   plan_public_flags()            pro_pin / priority per cafe  [anon, authenticated]
--   shop_has_feature(shop_id, f)   placement OR plan (redefined, grants unchanged)
--   plan_effective, plan_effective_all, plan_window_state,
--   plan_setting_int, plan_limit_value   internal helpers      [server only]
--
-- Views
--   shop_marker_tiers     redefined: same columns + pin_source.
--                         sponsored placement -> 'promoted' (top);
--                         partner placement OR plan pro_pin -> 'partner';
--                         else 'standard'. pin_source = 'placement' |
--                         'plan' | null, so the client can style the Pro
--                         pin apart from an admin Partner pin later.
--   shop_search_priority  (shop_id, priority) for approved cafes whose
--                         plan has priority_search. Absent = no priority.
--
-- "Server only" functions are callable from security definer RPCs
-- (which run as the function owner) but not by anon/authenticated
-- directly. They take any shop id and do not check the caller, so
-- T1.3 gates (including accept_staff_invite, whose caller is not
-- yet staff) can use them. Owners read the same numbers through
-- my_owner_plan.
--
-- ---------------------------------------------------------
-- Rollback (one transaction). Restores the placement-only
-- shop_has_feature and shop_marker_tiers:
--   begin;
--   drop view if exists public.shop_search_priority;
--   drop view if exists public.shop_marker_tiers;
--   -- then re-run the shop_marker_tiers view + grant from
--   -- 20260909_shop_placements.sql and the shop_has_feature
--   -- definition from 20261126_placement_theme.sql
--   drop function if exists public.my_owner_plan();
--   drop function if exists public.get_plan_catalog();
--   drop function if exists public.owner_cafe_count(uuid);
--   drop function if exists public.shop_usage(uuid, text);
--   drop function if exists public.shop_limit(uuid, text);
--   drop function if exists public.plan_limit_value(text, uuid, text);
--   drop function if exists public.shop_plan(uuid);
--   drop function if exists public.plan_public_flags();
--   drop function if exists public.plan_effective_all();
--   drop function if exists public.plan_effective(uuid);
--   drop function if exists public.plan_window_state(text, timestamptz, timestamptz, timestamptz);
--   drop function if exists public.plan_setting_int(text, text, integer);
--   drop index if exists public.loyalty_vouchers_redeemed_shop_idx;
--   notify pgrst, 'reload schema';
--   commit;
-- shop_card_sidecars reads shop_marker_tiers, so recreate the view
-- in the same transaction.
-- =========================================================

-- --- Usage index ---
-- monthly_redemptions reads redeemed vouchers per cafe per month.
create index if not exists loyalty_vouchers_redeemed_shop_idx
  on public.loyalty_vouchers (redeemed_shop_id, redeemed_at)
  where status = 'redeemed';

-- --- Settings helper ---
-- Non-negative whole number from program_settings[key][field], or the
-- default when the row, field, or shape is missing.
create or replace function public.plan_setting_int(p_key text, p_field text, p_default integer)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select case
        when jsonb_typeof(ps.value -> p_field) = 'number'
         and (ps.value ->> p_field)::numeric >= 0
         and (ps.value ->> p_field)::numeric <= 100000
        then floor((ps.value ->> p_field)::numeric)::integer
      end
      from public.program_settings ps
      where ps.key = p_key
    ),
    p_default
  );
$$;

comment on function public.plan_setting_int(text, text, integer) is
  'Internal. Whole-number program setting with a default (e.g. limits.grace_days, chain.min_cafes).';

-- --- Date window -> state ---
-- Pure; p_grace_until is the effective one (already defaulted).
-- No SET clause so it can be inlined into the callers below.
create or replace function public.plan_window_state(
  p_status text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_grace_until timestamptz
)
returns text
language sql
stable
as $$
  select case
    when p_status is distinct from 'active' then 'cancelled'
    when p_starts_at > now() then 'scheduled'
    when p_ends_at is null or p_ends_at > now() then 'active'
    when p_grace_until is not null and p_grace_until > now() then 'grace'
    else 'expired'
  end;
$$;

comment on function public.plan_window_state(text, timestamptz, timestamptz, timestamptz) is
  'Internal. cancelled | scheduled | active | grace | expired for a subscription, from its dates.';

-- --- Effective plan for one cafe (internal, no caller check) ---
create or replace function public.plan_effective(p_shop_id uuid)
returns table (
  shop_id uuid,
  tier text,
  state text,
  in_grace boolean,
  subscription_id uuid,
  subscription_owner_id uuid,
  source text,
  starts_at timestamptz,
  ends_at timestamptz,
  grace_until timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  with cfg as (
    select public.plan_setting_int('limits', 'grace_days', 7) as grace_days
  )
  select
    p_shop_id,
    coalesce(b.tier, 'starter'),
    coalesce(b.state, 'starter'),
    coalesce(b.state = 'grace', false),
    b.id,
    b.owner_id,
    b.source,
    b.starts_at,
    b.ends_at,
    b.grace_until
  from cfg
  left join lateral (
    select
      s.id,
      s.owner_id,
      s.tier,
      s.source,
      s.starts_at,
      s.ends_at,
      w.grace_until,
      w.state
    from public.owner_subscription_shops ss
    join public.owner_subscriptions s on s.id = ss.subscription_id
    join public.shop_claims c
      on c.shop_id = ss.shop_id
     and c.claimant_id = s.owner_id
     and c.status = 'verified'
    left join public.plan_tiers t on t.code = s.tier
    cross join lateral (
      select
        g.grace_until,
        public.plan_window_state(s.status, s.starts_at, s.ends_at, g.grace_until) as state
      from (
        select case
          when s.ends_at is null then null
          else coalesce(s.grace_until, s.ends_at + make_interval(days => cfg.grace_days))
        end as grace_until
      ) g
    ) w
    where ss.shop_id = p_shop_id
      and s.status = 'active'
      and w.state in ('active', 'grace')
    order by
      (w.state = 'active') desc,
      coalesce(t.sort_order, 0) desc,
      s.ends_at desc nulls first,
      s.starts_at desc,
      s.id
    limit 1
  ) b on true;
$$;

comment on function public.plan_effective(uuid) is
  'Internal, no caller check. Effective plan for a cafe: tier, state (starter | active | grace), in_grace, and the covering subscription. Starter when nothing is in force or the subscriber is no longer the verified owner.';

-- --- Effective plan for every covered cafe (internal) ---
-- Same rules as plan_effective, set-based, for views that read many
-- cafes at once. Only cafes with a subscription in force appear.
create or replace function public.plan_effective_all()
returns table (
  shop_id uuid,
  tier text,
  state text
)
language sql
stable
security definer
set search_path = public
rows 100
as $$
  with cfg as (
    select public.plan_setting_int('limits', 'grace_days', 7) as grace_days
  ),
  candidates as (
    select
      ss.shop_id,
      s.id,
      s.tier,
      s.starts_at,
      s.ends_at,
      coalesce(t.sort_order, 0) as tier_rank,
      public.plan_window_state(
        s.status,
        s.starts_at,
        s.ends_at,
        case
          when s.ends_at is null then null
          else coalesce(s.grace_until, s.ends_at + make_interval(days => cfg.grace_days))
        end
      ) as state
    from cfg
    cross join public.owner_subscriptions s
    join public.owner_subscription_shops ss on ss.subscription_id = s.id
    join public.shop_claims c
      on c.shop_id = ss.shop_id
     and c.claimant_id = s.owner_id
     and c.status = 'verified'
    left join public.plan_tiers t on t.code = s.tier
    where s.status = 'active'
      and s.starts_at <= now()
  )
  select distinct on (x.shop_id)
    x.shop_id,
    x.tier,
    x.state
  from candidates x
  where x.state in ('active', 'grace')
  order by x.shop_id, (x.state = 'active') desc, x.tier_rank desc, x.ends_at desc nulls first, x.starts_at desc, x.id;
$$;

comment on function public.plan_effective_all() is
  'Internal, no caller check. Effective paid plan for every cafe that has one in force (active or grace). Cafes not listed are Starter.';

-- --- Public plan flags (boolean only) ---
-- What the map and search may show about any approved cafe: whether
-- its plan grants the Pro pin and priority search. No tier, dates,
-- source or owner.
create or replace function public.plan_public_flags()
returns table (
  shop_id uuid,
  pro_pin boolean,
  priority boolean
)
language sql
stable
security definer
set search_path = public
rows 100
as $$
  select
    e.shop_id,
    coalesce((t.features -> 'pro_pin') = 'true'::jsonb, false),
    coalesce((t.features -> 'priority_search') = 'true'::jsonb, false)
  from public.plan_effective_all() e
  join public.plan_tiers t on t.code = e.tier
  join public.shops sh on sh.id = e.shop_id
  where sh.status = 'approved'
    and (
      (t.features -> 'pro_pin') = 'true'::jsonb
      or (t.features -> 'priority_search') = 'true'::jsonb
    );
$$;

comment on function public.plan_public_flags() is
  'Public. Approved cafes whose plan grants the Pro pin or priority search, as booleans only. Backs shop_marker_tiers and shop_search_priority.';

-- --- shop_plan (owner / admin) ---
create or replace function public.shop_plan(p_shop_id uuid)
returns table (
  shop_id uuid,
  tier text,
  state text,
  in_grace boolean,
  subscription_id uuid,
  subscription_owner_id uuid,
  source text,
  starts_at timestamptz,
  ends_at timestamptz,
  grace_until timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  -- auth.uid() is null only for trusted server roles (anon has no
  -- execute grant).
  if auth.uid() is not null
     and not public.is_admin()
     and not public.is_shop_owner(p_shop_id) then
    raise exception 'You can only see the plan for cafes you manage.';
  end if;

  return query select * from public.plan_effective(p_shop_id);
end;
$$;

comment on function public.shop_plan(uuid) is
  'Effective plan for a cafe: tier (starter | pro | chain), state (starter | active | grace), in_grace, covering subscription and dates. Verified owner or admin only.';

-- --- Limits ---
-- Cap for one key on a known tier. Null = unlimited. A key the tier
-- does not list fails closed (0); every tier lists every key by
-- convention (20261215_plan_subscriptions_pioneer.sql).
-- gallery_photos keeps today's placement rule: a running placement
-- with featured_photos gives at least 8 (update_owner_shop's number).
create or replace function public.plan_limit_value(p_tier text, p_shop_id uuid, p_key text)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  lim jsonb;
  val integer;
begin
  if p_key is null or p_key !~ '^[a-z][a-z0-9_]{1,40}$' then
    raise exception 'Unknown limit';
  end if;

  select t.limits into lim from public.plan_tiers t where t.code = p_tier;

  if lim is null or not (lim ? p_key) then
    val := 0;
  elsif jsonb_typeof(lim -> p_key) = 'null' then
    val := null;
  else
    val := (lim ->> p_key)::integer;
  end if;

  if p_key = 'gallery_photos'
     and val is not null
     and exists (
       select 1
       from public.shop_placements p
       where p.shop_id = p_shop_id
         and p.starts_at <= now()
         and p.ends_at > now()
         and coalesce((p.features -> 'featured_photos') = 'true'::jsonb, false)
     ) then
    val := greatest(val, 8);
  end if;

  return val;
end;
$$;

comment on function public.plan_limit_value(text, uuid, text) is
  'Internal. Limit for a key on a given tier for a cafe (null = unlimited), including the placement featured_photos gallery rule.';

create or replace function public.shop_limit(p_shop_id uuid, p_key text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select public.plan_limit_value(
    (select e.tier from public.plan_effective(p_shop_id) e),
    p_shop_id,
    p_key
  );
$$;

comment on function public.shop_limit(uuid, text) is
  'Server only, no caller check. Cap for stamp_cards | cashier_seats | gallery_photos | monthly_redemptions on the cafe''s effective plan. Null = unlimited.';

-- --- Usage (computed on read) ---
create or replace function public.shop_usage(p_shop_id uuid, p_key text)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  owner_uid uuid;
  n integer;
  manila_month timestamp;
begin
  if p_key = 'stamp_cards' then
    -- Cards on this cafe that are not ended (live or scheduled) and
    -- not switched off by a downgrade.
    select count(distinct c.id)::integer into n
    from public.loyalty_card_shops cs
    join public.loyalty_cards c on c.id = cs.card_id
    where cs.shop_id = p_shop_id
      and c.enabled
      and c.cancelled_at is null
      and c.ends_at > now()
      and c.plan_inactive_at is null;
    return n;

  elsif p_key = 'cashier_seats' then
    -- Active staff under the current verified owner (what
    -- is_shop_staff honours) plus that owner's open invite links that
    -- include this cafe (each would take a seat when accepted).
    select c.claimant_id into owner_uid
    from public.shop_claims c
    where c.shop_id = p_shop_id
      and c.status = 'verified'
    limit 1;
    if owner_uid is null then
      return 0;
    end if;

    select
      (
        select count(*)
        from public.shop_staff st
        where st.shop_id = p_shop_id
          and st.status = 'active'
          and st.invited_by = owner_uid
      )
      + (
        select count(*)
        from public.shop_staff_invites i
        where i.created_by = owner_uid
          and i.used_at is null
          and i.revoked_at is null
          and i.expires_at > now()
          and p_shop_id = any (i.shop_ids)
      )
    into n;
    return n;

  elsif p_key = 'gallery_photos' then
    select coalesce(cardinality(s.gallery_object_keys), 0) into n
    from public.shops s
    where s.id = p_shop_id;
    return coalesce(n, 0);

  elsif p_key = 'monthly_redemptions' then
    -- Calendar month in Asia/Manila.
    manila_month := date_trunc('month', now() at time zone 'Asia/Manila');
    select count(*)::integer into n
    from public.loyalty_vouchers v
    where v.redeemed_shop_id = p_shop_id
      and v.status = 'redeemed'
      and v.redeemed_at >= (manila_month at time zone 'Asia/Manila')
      and v.redeemed_at < ((manila_month + interval '1 month') at time zone 'Asia/Manila');
    return n;
  end if;

  raise exception 'Unknown usage key';
end;
$$;

comment on function public.shop_usage(uuid, text) is
  'Server only, no caller check. Current usage for stamp_cards (not ended, not plan-inactive) | cashier_seats (active staff + open invites under the current owner) | gallery_photos | monthly_redemptions (Asia/Manila month).';

-- --- Owner cafe count (Chain threshold helper) ---
create or replace function public.owner_cafe_count(p_owner_id uuid default null)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  target uuid := coalesce(p_owner_id, auth.uid());
begin
  if target is null then
    return 0;
  end if;
  if auth.uid() is not null
     and target <> auth.uid()
     and not public.is_admin() then
    raise exception 'You can only count your own cafes.';
  end if;

  return (
    select count(*)::integer
    from public.shop_claims c
    join public.shops s on s.id = c.shop_id
    where c.claimant_id = target
      and c.status = 'verified'
      and s.status = 'approved'
  );
end;
$$;

comment on function public.owner_cafe_count(uuid) is
  'Approved cafes the account is verified owner of. Caller''s own (default) or any for admins. Informs Chain eligibility; never changes a tier.';

-- --- shop_has_feature: placement OR plan ---
-- Same signature, return type, volatility, security and grants as
-- 20261126_placement_theme.sql. The placement half is unchanged, so
-- placement-only cafes behave exactly as before.
create or replace function public.shop_has_feature(p_shop_id uuid, p_feature text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.shop_placements p
    where p.shop_id = p_shop_id
      and p.starts_at <= now()
      and p.ends_at > now()
      and coalesce((p.features -> p_feature) = 'true'::jsonb, false)
  )
  or coalesce((
    select (t.features -> p_feature) = 'true'::jsonb
    from public.plan_effective(p_shop_id) e
    join public.plan_tiers t on t.code = e.tier
  ), false);
$$;

comment on function public.shop_has_feature(uuid, text) is
  'True when a running placement OR the cafe''s effective plan (plan_tiers.features) turns the feature on.';

-- --- my_owner_plan ---
create or replace function public.my_owner_plan()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  limit_keys text[] := array['stamp_cards', 'cashier_seats', 'gallery_photos', 'monthly_redemptions'];
  cafes jsonb;
  subs jsonb;
  pioneers jsonb;
  open_request jsonb;
  cafe_count integer;
  min_cafes integer := public.plan_setting_int('chain', 'min_cafes', 3);
  grace_days integer := public.plan_setting_int('limits', 'grace_days', 7);
begin
  if uid is null then
    raise exception 'Sign in to see your plan.';
  end if;

  select coalesce(jsonb_agg(item order by sort_name, sort_id), '[]'::jsonb)
    into cafes
  from (
    select
      s.name as sort_name,
      s.id as sort_id,
      jsonb_build_object(
        'shop_id', s.id,
        'name', s.name,
        'shop_status', s.status::text,
        'is_chain', s.is_chain,
        'plan', jsonb_build_object(
          'tier', p.tier,
          'label', t.label,
          'state', p.state,
          'in_grace', p.in_grace,
          'subscription_id', p.subscription_id,
          'source', p.source,
          'starts_at', p.starts_at,
          'ends_at', p.ends_at,
          'grace_until', p.grace_until
        ),
        'plan_features', coalesce(t.features, '{}'::jsonb),
        'features', (
          select coalesce(jsonb_object_agg(f.k, f.v), '{}'::jsonb)
          from (
            select x.k, bool_or(x.v) as v
            from (
              select pf.key as k, pf.value = 'true'::jsonb as v
              from jsonb_each(coalesce(t.features, '{}'::jsonb)) pf
              union all
              select plf.key, plf.value = 'true'::jsonb
              from public.shop_placements pl
              cross join lateral jsonb_each(
                case when jsonb_typeof(pl.features) = 'object' then pl.features else '{}'::jsonb end
              ) plf
              where pl.shop_id = s.id
                and pl.starts_at <= now()
                and pl.ends_at > now()
            ) x
            group by x.k
          ) f
        ),
        'limits', (
          select jsonb_object_agg(k, public.plan_limit_value(p.tier, s.id, k))
          from unnest(limit_keys) as k
        ),
        'usage', (
          select jsonb_object_agg(k, public.shop_usage(s.id, k))
          from unnest(limit_keys) as k
        )
      ) as item
    from public.shop_claims c
    join public.shops s on s.id = c.shop_id
    cross join lateral public.plan_effective(s.id) p
    left join public.plan_tiers t on t.code = p.tier
    where c.claimant_id = uid
      and c.status = 'verified'
  ) cafe_rows;

  select coalesce(jsonb_agg(item order by sort_start desc, sort_id), '[]'::jsonb)
    into subs
  from (
    select
      s.starts_at as sort_start,
      s.id as sort_id,
      jsonb_build_object(
        'id', s.id,
        'tier', s.tier,
        'source', s.source,
        'status', s.status,
        'state', public.plan_window_state(s.status, s.starts_at, s.ends_at, g.grace_until),
        'starts_at', s.starts_at,
        'ends_at', s.ends_at,
        'grace_until', g.grace_until,
        'cancelled_at', s.cancelled_at,
        'locked_monthly_price', s.locked_monthly_price,
        'discount_pct', s.discount_pct,
        'shop_ids', coalesce((
          select jsonb_agg(ss.shop_id order by ss.shop_id)
          from public.owner_subscription_shops ss
          where ss.subscription_id = s.id
        ), '[]'::jsonb),
        -- Cafes this subscription can cover now (caller still verified owner).
        'covered_shop_ids', coalesce((
          select jsonb_agg(ss.shop_id order by ss.shop_id)
          from public.owner_subscription_shops ss
          join public.shop_claims c
            on c.shop_id = ss.shop_id
           and c.claimant_id = s.owner_id
           and c.status = 'verified'
          where ss.subscription_id = s.id
        ), '[]'::jsonb)
      ) as item
    from public.owner_subscriptions s
    cross join lateral (
      select case
        when s.ends_at is null then null
        else coalesce(s.grace_until, s.ends_at + make_interval(days => grace_days))
      end as grace_until
    ) g
    where s.owner_id = uid
    order by s.starts_at desc
    limit 50
  ) sub_rows;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', pe.id,
      'shop_id', pe.shop_id,
      'status', pe.status,
      'enrolled_at', pe.enrolled_at,
      'free_until', pe.free_until,
      'discount_pct', pe.discount_pct,
      'subscription_id', pe.subscription_id,
      'ended_at', pe.ended_at,
      'end_reason', pe.end_reason
    ) order by pe.enrolled_at desc), '[]'::jsonb)
    into pioneers
  from public.pioneer_enrollments pe
  where pe.owner_id = uid;

  select jsonb_build_object(
      'id', r.id,
      'requested_tier', r.requested_tier,
      'shop_id', r.shop_id,
      'status', r.status,
      'created_at', r.created_at
    )
    into open_request
  from public.plan_requests r
  where r.owner_id = uid
    and r.status in ('open', 'contacted')
  order by r.created_at desc
  limit 1;

  cafe_count := public.owner_cafe_count(uid);

  return jsonb_build_object(
    'cafes', cafes,
    'subscriptions', subs,
    'pioneer', pioneers,
    'open_request', open_request,
    'chain', jsonb_build_object(
      'min_cafes', min_cafes,
      'cafe_count', cafe_count,
      'qualifies', cafe_count >= min_cafes
    )
  );
end;
$$;

comment on function public.my_owner_plan() is
  'Caller''s plan summary: per verified cafe {plan, plan_features, features (placement OR plan), limits (null = unlimited), usage}, own subscriptions with derived state, Pioneer enrollments, open upgrade request, and Chain eligibility (informational).';

-- --- Public catalog ---
create or replace function public.get_plan_catalog()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'tiers', coalesce((
      select jsonb_agg(jsonb_build_object(
          'code', t.code,
          'label', t.label,
          'monthly_price', t.monthly_price,
          'currency', t.currency,
          'features', t.features,
          'limits', t.limits,
          'sort_order', t.sort_order
        ) order by t.sort_order, t.code)
      from public.plan_tiers t
    ), '[]'::jsonb),
    'settings', jsonb_build_object(
      'grace_days', public.plan_setting_int('limits', 'grace_days', 7),
      'near_pct', public.plan_setting_int('limits', 'near_pct', 80),
      'redemptions_mode', coalesce((
        select ps.value ->> 'redemptions_mode'
        from public.program_settings ps
        where ps.key = 'limits'
      ), 'soft'),
      'chain_min_cafes', public.plan_setting_int('chain', 'min_cafes', 3),
      'pioneer', jsonb_build_object(
        'enabled', coalesce((
          select (ps.value -> 'enabled') = 'true'::jsonb
          from public.program_settings ps
          where ps.key = 'pioneer'
        ), false),
        'tier', (
          select ps.value ->> 'tier'
          from public.program_settings ps
          where ps.key = 'pioneer'
        ),
        'free_days', public.plan_setting_int('pioneer', 'free_days', 365),
        'slots_total', public.plan_setting_int('pioneer', 'slots_total', 50)
      )
    )
  );
$$;

comment on function public.get_plan_catalog() is
  'Public tier catalog: code, label, monthly_price (null = coming soon), currency, features, limits, plus grace / warning / Chain / Pioneer settings. No owner data.';

-- --- Map pin: placement pin merged with the plan's Pro pin ---
-- Columns shop_id, marker_tier keep their names and types; pin_source
-- is appended (create or replace view only allows appending).
create or replace view public.shop_marker_tiers
with (security_invoker = true) as
select
  s.id as shop_id,
  case
    when pl.sponsored then 'promoted'
    when pl.partner or pp.shop_id is not null then 'partner'
    else 'standard'
  end as marker_tier,
  case
    when pl.sponsored or pl.partner then 'placement'
    when pp.shop_id is not null then 'plan'
  end as pin_source
from public.shops s
cross join lateral (
  select
    coalesce(bool_or(p.kind = 'sponsored'), false) as sponsored,
    coalesce(bool_or(p.kind = 'partner'), false) as partner
  from public.shop_placements p
  where p.shop_id = s.id
    and p.starts_at <= now()
    and p.ends_at > now()
) pl
left join (
  select f.shop_id
  from public.plan_public_flags() f
  where f.pro_pin
) pp on pp.shop_id = s.id
where s.status = 'approved';

comment on view public.shop_marker_tiers is
  'Effective map pin tier for approved shops: sponsored placement -> promoted; partner placement or plan Pro pin -> partner; else standard. pin_source: placement | plan | null.';

-- --- Search priority (boolean only) ---
create or replace view public.shop_search_priority
with (security_invoker = true) as
select
  f.shop_id,
  true as priority
from public.plan_public_flags() f
where f.priority;

comment on view public.shop_search_priority is
  'Approved cafes whose plan grants priority search. A cafe not listed has no priority. Exposes nothing else.';

-- --- Privileges ---
-- Internal helpers: server only.
revoke all on function public.plan_setting_int(text, text, integer) from public, anon, authenticated;
revoke all on function public.plan_window_state(text, timestamptz, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.plan_effective(uuid) from public, anon, authenticated;
revoke all on function public.plan_effective_all() from public, anon, authenticated;
revoke all on function public.plan_limit_value(text, uuid, text) from public, anon, authenticated;
revoke all on function public.shop_limit(uuid, text) from public, anon, authenticated;
revoke all on function public.shop_usage(uuid, text) from public, anon, authenticated;

-- Signed-in only.
revoke all on function public.shop_plan(uuid) from public, anon;
revoke all on function public.owner_cafe_count(uuid) from public, anon;
revoke all on function public.my_owner_plan() from public, anon;
revoke all on function public.shop_has_feature(uuid, text) from public, anon;
grant execute on function public.shop_plan(uuid) to authenticated;
grant execute on function public.owner_cafe_count(uuid) to authenticated;
grant execute on function public.my_owner_plan() to authenticated;
grant execute on function public.shop_has_feature(uuid, text) to authenticated;

-- Public: catalog and the boolean flags behind the two views (the
-- views are security_invoker, so anon needs execute on the function).
revoke all on function public.get_plan_catalog() from public;
revoke all on function public.plan_public_flags() from public;
grant execute on function public.get_plan_catalog() to anon, authenticated;
grant execute on function public.plan_public_flags() to anon, authenticated;

revoke all on public.shop_marker_tiers from public, anon, authenticated;
revoke all on public.shop_search_priority from public, anon, authenticated;
grant select on public.shop_marker_tiers to anon, authenticated;
grant select on public.shop_search_priority to anon, authenticated;

notify pgrst, 'reload schema';
