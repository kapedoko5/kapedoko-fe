-- =========================================================
-- KapéDoko — Admin RPCs: plans, settings, subscriptions, Pioneer
-- =========================================================
-- Ticket #82 (plan task T1.4, docs/plans/freemium-alignment.md).
-- Functions only: no table, column, policy or row is changed.
--
-- Run AFTER 20261216_plan_entitlements.sql. Needs:
--   is_admin()                        20260928_favorites_profiles_moderation.sql
--   admin_write_audit()               20260929_admin_portal.sql
--   shop_claims, moderate_shop_claim  20260930_cafe_owners_catalog.sql
--   notify()                          20261208_notifications.sql
--   shops.is_chain                    20261210_shop_is_chain.sql
--   plan tables                       20261215_plan_subscriptions_pioneer.sql
--   plan_effective, shop_limit, shop_usage, plan_window_state,
--   plan_setting_int, owner_cafe_count 20261216_plan_entitlements.sql
-- Independent of the T1.3 gates file. Safe to re-run.
--
-- Rules shared by every admin_* function below
--   * security definer, set search_path = public.
--   * First statement: is_admin() or raise 'Admin only'.
--   * Execute revoked from public and anon, granted to authenticated
--     (the admin check is inside). Internal helpers are revoked from
--     every API role.
--   * Every write calls admin_write_audit exactly once (wrappers rely
--     on the functions they wrap). Reads are not audited.
--   * admin_notes / created_by / updated_by / handled_by are only
--     readable through these functions (no API column grants).
--
-- Pioneer slots
--   * One global transaction advisory lock,
--     pg_advisory_xact_lock(hashtext('pioneer_slots'), 0), taken by
--     admin_enroll_pioneer, admin_end_pioneer and
--     admin_set_program_setting('pioneer...'). It is held until
--     commit/rollback, so two admins racing for the last slot are
--     serialised: the second one re-counts after the first commits.
--     The count is read after the lock, so these functions refuse to
--     run outside READ COMMITTED (a REPEATABLE READ snapshot would be
--     taken before the lock and miss the other session's row).
--   * A slot is held by enrollments with status active or graduated
--     (a graduated Pioneer was one of the first 50 and keeps that
--     place). forfeited and revoked FREE the slot.
--   * pioneer_enrollments.shop_id is unique for ever, so a cafe with
--     any enrollment row (even forfeited/revoked) cannot be enrolled
--     again through admin_enroll_pioneer.
--   * one_per_owner counts the owner's slot-holding enrollments only.
--
-- Two end dates, kept equal
--   pioneer_enrollments.free_until always equals ends_at of the
--   linked owner_subscriptions row. Every function here that moves a
--   Pioneer subscription's ends_at (enroll, extend_pioneer,
--   end_pioneer, extend_subscription) re-syncs every active enrollment
--   on that subscription in the same statement batch. If one owner
--   has several Pioneer cafes (only when one_per_owner is false) they
--   share one subscription and therefore one date; ending one of them
--   splits that cafe onto its own subscription first.
--   admin_assign_subscription and admin_cancel_subscription refuse
--   Pioneer subscriptions that still have an active enrollment (use
--   the Pioneer functions), so nothing else can drift the dates.
--
-- Ending (graduate / forfeit / revoke / cancel) respects grace
--   ends_at is moved to now() and grace_until is cleared, so the
--   default grace (program_settings.limits.grace_days) runs from now
--   and the owner can pick which cards to keep. Only
--   admin_cancel_subscription(..., p_immediate => true) skips grace
--   (status 'cancelled' is never in force). A plan that has not
--   started before the current transaction cannot get ends_at = now()
--   (must be after starts_at): cancel then cancels it outright, and
--   admin_end_pioneer refuses (roll the transaction back instead).
--
-- Not done here
--   * Pioneer badge: no Pioneer badge_names row is seeded anywhere in
--     db/, so pioneer_enrollments.badge_award_id is left null.
--   * Notifications: owners get one 'owner' notification when a plan
--     is assigned (or its tier changes) and when a Pioneer slot is
--     given. Nothing on extend, cancel, end or request handling.
--
-- ---------------------------------------------------------
-- Rollback (one transaction; functions only, no data):
--   begin;
--   drop function if exists public.admin_claim_context(uuid);
--   drop function if exists public.admin_verify_claim(uuid, boolean, integer, numeric, text);
--   drop function if exists public.admin_end_pioneer(uuid, text, text);
--   drop function if exists public.admin_extend_pioneer(uuid, timestamptz, integer, text);
--   drop function if exists public.admin_enroll_pioneer(uuid, integer, numeric, text);
--   drop function if exists public.admin_pioneer_overview();
--   drop function if exists public.admin_handle_plan_request(uuid, text, text, uuid);
--   drop function if exists public.admin_cancel_subscription(uuid, text, boolean);
--   drop function if exists public.admin_extend_subscription(uuid, timestamptz, integer, timestamptz, text, text);
--   drop function if exists public.admin_assign_subscription(uuid, text, text, uuid[], timestamptz, timestamptz, timestamptz, numeric, numeric, text, text, uuid);
--   drop function if exists public.admin_list_plan_requests(text, integer, integer);
--   drop function if exists public.admin_list_owner_subscriptions(text, uuid, integer, integer);
--   drop function if exists public.admin_set_program_setting(text, jsonb);
--   drop function if exists public.admin_list_program_settings();
--   drop function if exists public.admin_update_plan_tier(text, text, numeric, text, jsonb, jsonb, boolean);
--   drop function if exists public.admin_list_plan_tiers();
--   drop function if exists public.pioneer_sync_free_until(uuid);
--   drop function if exists public.pioneer_slot_counts();
--   drop function if exists public.pioneer_lock();
--   drop function if exists public.plan_admin_setting_value(text, text, jsonb);
--   drop function if exists public.plan_admin_pioneer_json(uuid);
--   drop function if exists public.plan_admin_request_json(uuid);
--   drop function if exists public.plan_admin_tier_json(text);
--   drop function if exists public.plan_admin_subscription_json(uuid);
--   drop function if exists public.plan_admin_append_note(text, text);
--   drop function if exists public.plan_admin_date_label(timestamptz);
--   drop function if exists public.plan_admin_grace(timestamptz, timestamptz);
--   drop function if exists public.plan_admin_text(text, integer, text);
--   notify pgrst, 'reload schema';
--   commit;
-- =========================================================

-- ---------------------------------------------------------
-- Internal helpers (no API grants)
-- ---------------------------------------------------------

-- Collapsed, trimmed text; null when blank; raises when too long.
create or replace function public.plan_admin_text(p_value text, p_max integer, p_label text)
returns text
language plpgsql
immutable
as $$
declare
  clean text := nullif(btrim(regexp_replace(coalesce(p_value, ''), '\s+', ' ', 'g')), '');
begin
  if clean is not null and char_length(clean) > p_max then
    raise exception '% can be at most % characters.', p_label, p_max;
  end if;
  return clean;
end;
$$;

-- Effective grace end: stored grace_until, else ends_at + grace_days.
create or replace function public.plan_admin_grace(p_ends_at timestamptz, p_grace_until timestamptz)
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_ends_at is null then null
    else coalesce(p_grace_until, p_ends_at + make_interval(days => public.plan_setting_int('limits', 'grace_days', 7)))
  end;
$$;

-- "March 5, 2027" in Asia/Manila, for notification copy.
create or replace function public.plan_admin_date_label(p_at timestamptz)
returns text
language sql
stable
as $$
  select to_char(p_at at time zone 'Asia/Manila', 'FMMonth FMDD, YYYY');
$$;

-- Appends "[YYYY-MM-DD] note" to an admin_notes value; keeps the
-- newest 2000 characters (the column limit).
create or replace function public.plan_admin_append_note(p_existing text, p_note text)
returns text
language sql
stable
as $$
  select case
    when nullif(btrim(coalesce(p_note, '')), '') is null then p_existing
    else right(
      concat_ws(
        E'\n',
        nullif(p_existing, ''),
        '[' || to_char(now() at time zone 'Asia/Manila', 'YYYY-MM-DD') || '] ' || btrim(p_note)
      ),
      2000
    )
  end;
$$;

-- One subscription as the admin screens see it.
create or replace function public.plan_admin_subscription_json(p_subscription_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', s.id,
    'owner_id', s.owner_id,
    'tier', s.tier,
    'tier_label', t.label,
    'source', s.source,
    'status', s.status,
    'state', public.plan_window_state(s.status, s.starts_at, s.ends_at, g.grace_until),
    'starts_at', s.starts_at,
    'ends_at', s.ends_at,
    'grace_until', s.grace_until,
    'effective_grace_until', g.grace_until,
    'locked_monthly_price', s.locked_monthly_price,
    'discount_pct', s.discount_pct,
    'billing_ref', s.billing_ref,
    'admin_notes', s.admin_notes,
    'cancelled_at', s.cancelled_at,
    'created_by', s.created_by,
    'created_at', s.created_at,
    'updated_by', s.updated_by,
    'updated_at', s.updated_at,
    'shops', coalesce((
      select jsonb_agg(jsonb_build_object(
          'shop_id', ss.shop_id,
          'name', sh.name,
          'covered', exists (
            select 1 from public.shop_claims c
            where c.shop_id = ss.shop_id
              and c.claimant_id = s.owner_id
              and c.status = 'verified'
          )
        ) order by sh.name, ss.shop_id)
      from public.owner_subscription_shops ss
      join public.shops sh on sh.id = ss.shop_id
      where ss.subscription_id = s.id
    ), '[]'::jsonb),
    'pioneer_enrollment_ids', coalesce((
      select jsonb_agg(pe.id order by pe.enrolled_at)
      from public.pioneer_enrollments pe
      where pe.subscription_id = s.id
    ), '[]'::jsonb)
  )
  from public.owner_subscriptions s
  left join public.plan_tiers t on t.code = s.tier
  cross join lateral (
    select public.plan_admin_grace(s.ends_at, s.grace_until) as grace_until
  ) g
  where s.id = p_subscription_id;
$$;

create or replace function public.plan_admin_tier_json(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'code', t.code,
    'label', t.label,
    'monthly_price', t.monthly_price,
    'currency', t.currency,
    'features', t.features,
    'limits', t.limits,
    'sort_order', t.sort_order,
    'subscriptions_in_force', (
      select count(*)::integer
      from public.owner_subscriptions s
      where s.tier = t.code
        and public.plan_window_state(
          s.status, s.starts_at, s.ends_at, public.plan_admin_grace(s.ends_at, s.grace_until)
        ) in ('active', 'grace')
    ),
    'updated_by', t.updated_by,
    'updated_at', t.updated_at
  )
  from public.plan_tiers t
  where t.code = p_code;
$$;

create or replace function public.plan_admin_request_json(p_request_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', r.id,
    'owner_id', r.owner_id,
    'email', u.email::text,
    'display_name', nullif(btrim(coalesce(p.display_name, '')), ''),
    'requested_tier', r.requested_tier,
    'requested_tier_label', t.label,
    'shop_id', r.shop_id,
    'shop_name', sh.name,
    'current_tier', case when r.shop_id is not null then (select e.tier from public.plan_effective(r.shop_id) e) end,
    'message', r.message,
    'status', r.status,
    'admin_notes', r.admin_notes,
    'handled_by', r.handled_by,
    'handled_by_name', nullif(btrim(coalesce(hp.display_name, '')), ''),
    'handled_at', r.handled_at,
    'subscription_id', r.subscription_id,
    'created_at', r.created_at,
    'updated_at', r.updated_at
  )
  from public.plan_requests r
  left join auth.users u on u.id = r.owner_id
  left join public.profiles p on p.id = r.owner_id
  left join public.profiles hp on hp.id = r.handled_by
  left join public.plan_tiers t on t.code = r.requested_tier
  left join public.shops sh on sh.id = r.shop_id
  where r.id = p_request_id;
$$;

create or replace function public.plan_admin_pioneer_json(p_enrollment_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', pe.id,
    'shop_id', pe.shop_id,
    'shop_name', sh.name,
    'shop_status', sh.status::text,
    'is_chain', sh.is_chain,
    'owner_id', pe.owner_id,
    'owner_email', u.email::text,
    'owner_display_name', nullif(btrim(coalesce(p.display_name, '')), ''),
    'owner_still_verified', exists (
      select 1 from public.shop_claims c
      where c.shop_id = pe.shop_id
        and c.claimant_id = pe.owner_id
        and c.status = 'verified'
    ),
    'status', pe.status,
    'holds_slot', pe.status in ('active', 'graduated'),
    'enrolled_at', pe.enrolled_at,
    'free_until', pe.free_until,
    'discount_pct', pe.discount_pct,
    'subscription_id', pe.subscription_id,
    'subscription', case when pe.subscription_id is not null
      then public.plan_admin_subscription_json(pe.subscription_id) end,
    'badge_award_id', pe.badge_award_id,
    'ended_at', pe.ended_at,
    'end_reason', pe.end_reason,
    'admin_notes', pe.admin_notes,
    'created_by', pe.created_by,
    'created_at', pe.created_at,
    'updated_at', pe.updated_at
  )
  from public.pioneer_enrollments pe
  left join public.shops sh on sh.id = pe.shop_id
  left join auth.users u on u.id = pe.owner_id
  left join public.profiles p on p.id = pe.owner_id
  where pe.id = p_enrollment_id;
$$;

-- Validates one program setting field and returns its normalised
-- JSON value. Known fields only.
create or replace function public.plan_admin_setting_value(p_section text, p_field text, p_value jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  full_key text := coalesce(p_section, '') || '.' || coalesce(p_field, '');
  kind text := jsonb_typeof(p_value);
  num numeric;
  lo integer;
  hi integer;
begin
  if p_value is null then
    raise exception 'Give a value for %.', full_key;
  end if;

  if full_key in (
    'pioneer.enabled',
    'pioneer.exclude_big_chains',
    'pioneer.one_per_owner',
    'stamp_cards.general_availability'
  ) then
    if kind <> 'boolean' then
      raise exception '% must be true or false.', full_key;
    end if;
    return p_value;
  end if;

  if full_key = 'pioneer.tier' then
    if kind <> 'string'
       or (p_value #>> '{}') = 'starter'
       or not exists (select 1 from public.plan_tiers t where t.code = (p_value #>> '{}')) then
      raise exception 'pioneer.tier must be a paid plan code, for example "pro".';
    end if;
    return p_value;
  end if;

  if full_key = 'pioneer.discount_pct' then
    if kind = 'null' then
      return p_value;
    end if;
    if kind <> 'number' or (p_value #>> '{}')::numeric < 0 or (p_value #>> '{}')::numeric > 100 then
      raise exception 'pioneer.discount_pct must be a number from 0 to 100, or null.';
    end if;
    return p_value;
  end if;

  if full_key = 'limits.redemptions_mode' then
    if kind <> 'string' or (p_value #>> '{}') <> 'soft' then
      raise exception 'limits.redemptions_mode can only be "soft": an earned voucher is never refused.';
    end if;
    return p_value;
  end if;

  select r.lo, r.hi into lo, hi
  from (values
    ('pioneer.slots_total', 0, 10000),
    ('pioneer.free_days', 1, 3650),
    ('limits.near_pct', 1, 100),
    ('limits.grace_days', 7, 365),
    ('chain.min_cafes', 2, 1000)
  ) as r(k, lo, hi)
  where r.k = full_key;

  if lo is null then
    raise exception 'Unknown setting %.', full_key;
  end if;
  if kind <> 'number' then
    raise exception '% must be a whole number from % to %.', full_key, lo, hi;
  end if;
  num := (p_value #>> '{}')::numeric;
  if num <> trunc(num) or num < lo or num > hi then
    raise exception '% must be a whole number from % to %.', full_key, lo, hi;
  end if;
  return to_jsonb(num::integer);
end;
$$;

-- Takes the single global Pioneer slot lock (see header).
create or replace function public.pioneer_lock()
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Pioneer slot changes must run in a READ COMMITTED transaction.';
  end if;
  perform pg_advisory_xact_lock(hashtext('pioneer_slots'), 0);
end;
$$;

-- Slots: total from settings, used = active + graduated.
create or replace function public.pioneer_slot_counts()
returns table (slots_total integer, slots_used integer, slots_remaining integer)
language sql
volatile
security definer
set search_path = public
as $$
  with t as (
    select public.plan_setting_int('pioneer', 'slots_total', 50) as total,
           (select count(*)::integer from public.pioneer_enrollments pe
            where pe.status in ('active', 'graduated')) as used
  )
  select t.total, t.used, greatest(t.total - t.used, 0) from t;
$$;

-- free_until := subscription ends_at for every active enrollment on
-- the subscription. Returns rows changed.
create or replace function public.pioneer_sync_free_until(p_subscription_id uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  n integer;
begin
  update public.pioneer_enrollments pe
  set free_until = s.ends_at
  from public.owner_subscriptions s
  where s.id = p_subscription_id
    and pe.subscription_id = s.id
    and pe.status = 'active'
    and s.ends_at is not null
    and s.ends_at > pe.enrolled_at
    and pe.free_until is distinct from s.ends_at;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ---------------------------------------------------------
-- Plans & settings
-- ---------------------------------------------------------

create or replace function public.admin_list_plan_tiers()
returns table (
  code text,
  label text,
  monthly_price numeric,
  currency text,
  features jsonb,
  limits jsonb,
  sort_order integer,
  subscriptions_in_force integer,
  updated_by uuid,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;

  return query
  select
    (j ->> 'code'),
    (j ->> 'label'),
    (j ->> 'monthly_price')::numeric,
    (j ->> 'currency'),
    (j -> 'features'),
    (j -> 'limits'),
    (j ->> 'sort_order')::integer,
    (j ->> 'subscriptions_in_force')::integer,
    (j ->> 'updated_by')::uuid,
    (j ->> 'updated_at')::timestamptz
  from public.plan_tiers t
  cross join lateral (select public.plan_admin_tier_json(t.code) as j) x
  order by t.sort_order, t.code;
end;
$$;

comment on function public.admin_list_plan_tiers() is
  'Admin only. Plan tiers with features, limits, price and how many subscriptions are in force (active or grace) on each.';

-- Null arguments keep the stored value. p_clear_price => true sets
-- monthly_price to null ("coming soon"). features and limits are
-- merged into the stored object (keys cannot be removed).
create or replace function public.admin_update_plan_tier(
  p_code text,
  p_label text default null,
  p_monthly_price numeric default null,
  p_currency text default null,
  p_features jsonb default null,
  p_limits jsonb default null,
  p_clear_price boolean default false
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  tier public.plan_tiers;
  new_label text;
  new_price numeric;
  new_currency text;
  new_features jsonb;
  new_limits jsonb;
  known_features text[];
  item record;
  before jsonb;
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;

  select * into tier from public.plan_tiers t where t.code = p_code for update;
  if tier.code is null then
    raise exception 'Plan was not found';
  end if;

  new_label := tier.label;
  if p_label is not null then
    new_label := public.plan_admin_text(p_label, 40, 'Plan name');
    if new_label is null or char_length(new_label) < 2 then
      raise exception 'Plan name must be 2 to 40 characters.';
    end if;
  end if;

  new_price := tier.monthly_price;
  if coalesce(p_clear_price, false) then
    new_price := null;
  elsif p_monthly_price is not null then
    if p_monthly_price < 0 or p_monthly_price > 1000000 then
      raise exception 'Monthly price must be from 0 to 1,000,000.';
    end if;
    if p_monthly_price <> round(p_monthly_price, 2) then
      raise exception 'Monthly price can have at most 2 decimals.';
    end if;
    new_price := p_monthly_price;
  end if;

  new_currency := tier.currency;
  if p_currency is not null then
    new_currency := upper(btrim(p_currency));
    if new_currency !~ '^[A-Z]{3}$' then
      raise exception 'Currency must be a 3-letter code such as PHP.';
    end if;
  end if;

  new_features := tier.features;
  if p_features is not null then
    if jsonb_typeof(p_features) <> 'object' then
      raise exception 'Features must be an object of true/false flags.';
    end if;
    select array_agg(distinct k) into known_features
    from public.plan_tiers t
    cross join lateral jsonb_object_keys(t.features) k;
    for item in select * from jsonb_each(p_features) loop
      if not (item.key = any (coalesce(known_features, '{}'::text[]))) then
        raise exception 'Unknown feature %.', item.key;
      end if;
      if jsonb_typeof(item.value) <> 'boolean' then
        raise exception 'Feature % must be true or false.', item.key;
      end if;
    end loop;
    new_features := tier.features || p_features;
  end if;

  new_limits := tier.limits;
  if p_limits is not null then
    if jsonb_typeof(p_limits) <> 'object' then
      raise exception 'Limits must be an object of whole numbers or null (unlimited).';
    end if;
    for item in select * from jsonb_each(p_limits) loop
      if item.key not in ('stamp_cards', 'cashier_seats', 'gallery_photos', 'monthly_redemptions') then
        raise exception 'Unknown limit %.', item.key;
      end if;
      if jsonb_typeof(item.value) = 'null' then
        continue;
      end if;
      if jsonb_typeof(item.value) <> 'number'
         or (item.value #>> '{}')::numeric < 0
         or (item.value #>> '{}')::numeric > 100000
         or (item.value #>> '{}')::numeric <> trunc((item.value #>> '{}')::numeric) then
        raise exception 'Limit % must be a whole number from 0 to 100000, or null for unlimited.', item.key;
      end if;
    end loop;
    new_limits := tier.limits || p_limits;
  end if;

  if new_label is not distinct from tier.label
     and new_price is not distinct from tier.monthly_price
     and new_currency is not distinct from tier.currency
     and new_features is not distinct from tier.features
     and new_limits is not distinct from tier.limits then
    return public.plan_admin_tier_json(tier.code);
  end if;

  before := jsonb_build_object(
    'label', tier.label, 'monthly_price', tier.monthly_price, 'currency', tier.currency,
    'features', tier.features, 'limits', tier.limits
  );

  update public.plan_tiers t
  set label = new_label,
      monthly_price = new_price,
      currency = new_currency,
      features = new_features,
      limits = new_limits
  where t.code = tier.code;

  perform public.admin_write_audit(
    'plan_tier.update',
    'plan_tier',
    tier.code,
    jsonb_build_object(
      'before', before,
      'after', jsonb_build_object(
        'label', new_label, 'monthly_price', new_price, 'currency', new_currency,
        'features', new_features, 'limits', new_limits
      )
    )
  );

  return public.plan_admin_tier_json(tier.code);
end;
$$;

comment on function public.admin_update_plan_tier(text, text, numeric, text, jsonb, jsonb, boolean) is
  'Admin only, audited (plan_tier.update). Edit label, monthly price (p_clear_price for "coming soon"), currency, and merge features (known keys, booleans) and limits (known keys, whole number or null). Null keeps a value.';

create or replace function public.admin_list_program_settings()
returns table (
  key text,
  value jsonb,
  description text,
  updated_by uuid,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;

  return query
  select ps.key, ps.value, ps.description, ps.updated_by, ps.updated_at
  from public.program_settings ps
  order by ps.key;
end;
$$;

comment on function public.admin_list_program_settings() is
  'Admin only. Program settings rows (pioneer, limits, chain, stamp_cards) as key -> jsonb object.';

-- p_key 'section.field' sets one field to p_value (a JSON scalar).
-- p_key 'section' merges p_value (an object of fields) into it.
-- Known fields only; see plan_admin_setting_value for ranges.
create or replace function public.admin_set_program_setting(p_key text, p_value jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  section text := split_part(coalesce(p_key, ''), '.', 1);
  field text := nullif(split_part(coalesce(p_key, ''), '.', 2), '');
  patch jsonb := '{}'::jsonb;
  item record;
  current_value jsonb;
  held integer;
  saved public.program_settings;
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;
  if section not in ('pioneer', 'limits', 'chain', 'stamp_cards')
     or split_part(coalesce(p_key, ''), '.', 3) <> '' then
    raise exception 'Unknown setting %.', coalesce(p_key, '(none)');
  end if;

  if field is not null then
    patch := jsonb_build_object(field, public.plan_admin_setting_value(section, field, p_value));
  else
    if p_value is null or jsonb_typeof(p_value) <> 'object' or p_value = '{}'::jsonb then
      raise exception 'Give an object of % fields to change.', section;
    end if;
    for item in select * from jsonb_each(p_value) loop
      patch := patch || jsonb_build_object(item.key, public.plan_admin_setting_value(section, item.key, item.value));
    end loop;
  end if;

  if section = 'pioneer' then
    -- Same lock as enrollment, so a slot cap change and an enrollment
    -- never interleave.
    perform public.pioneer_lock();
    if patch ? 'slots_total' then
      select c.slots_used into held from public.pioneer_slot_counts() c;
      if (patch ->> 'slots_total')::integer < held then
        raise exception 'Pioneer slots cannot go below the % slots already held.', held;
      end if;
    end if;
  end if;

  select ps.value into current_value
  from public.program_settings ps
  where ps.key = section
  for update;

  insert into public.program_settings as ps (key, value)
  values (section, patch)
  on conflict (key) do update
    set value = ps.value || excluded.value
  returning * into saved;

  perform public.admin_write_audit(
    'program_setting.update',
    'program_setting',
    section,
    jsonb_build_object(
      'key', p_key,
      'before', (
        select coalesce(jsonb_object_agg(k, coalesce(current_value, '{}'::jsonb) -> k), '{}'::jsonb)
        from jsonb_object_keys(patch) k
      ),
      'after', patch
    )
  );

  return jsonb_build_object(
    'key', saved.key,
    'value', saved.value,
    'description', saved.description,
    'updated_by', saved.updated_by,
    'updated_at', saved.updated_at
  );
end;
$$;

comment on function public.admin_set_program_setting(text, jsonb) is
  'Admin only, audited (program_setting.update). p_key "section.field" sets one field; p_key "section" merges an object. Known fields only: pioneer.{enabled,tier,slots_total,free_days,exclude_big_chains,one_per_owner,discount_pct}, limits.{redemptions_mode,near_pct,grace_days}, chain.min_cafes, stamp_cards.general_availability.';

-- ---------------------------------------------------------
-- Admin reads: owners, requests
-- ---------------------------------------------------------

-- One row per account that owns a verified cafe or has any
-- subscription, plan request or Pioneer enrollment.
create or replace function public.admin_list_owner_subscriptions(
  p_query text default null,
  p_owner_id uuid default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  owner_id uuid,
  email text,
  display_name text,
  role text,
  cafe_count integer,
  best_tier text,
  has_open_request boolean,
  cafes jsonb,
  subscriptions jsonb,
  open_requests jsonb,
  pioneer jsonb,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  term text := nullif(btrim(coalesce(p_query, '')), '');
  take integer := greatest(1, least(coalesce(p_limit, 50), 200));
  skip integer := greatest(0, coalesce(p_offset, 0));
  limit_keys text[] := array['stamp_cards', 'cashier_seats', 'gallery_photos', 'monthly_redemptions'];
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;
  if term is not null then
    term := nullif(btrim(regexp_replace(term, '[%_\\]', ' ', 'g')), '');
  end if;

  return query
  with owners as (
    select c.claimant_id as oid from public.shop_claims c where c.status = 'verified'
    union
    select s.owner_id from public.owner_subscriptions s
    union
    select r.owner_id from public.plan_requests r
    union
    select pe.owner_id from public.pioneer_enrollments pe where pe.owner_id is not null
  ),
  base as (
    select
      o.oid,
      u.email::text as em,
      nullif(btrim(coalesce(pr.display_name, '')), '') as dn,
      pr.role::text as rl,
      exists (
        select 1 from public.plan_requests r
        where r.owner_id = o.oid and r.status in ('open', 'contacted')
      ) as open_req
    from owners o
    join auth.users u on u.id = o.oid
    left join public.profiles pr on pr.id = o.oid
    where (p_owner_id is null or o.oid = p_owner_id)
      and (
        term is null
        or pr.display_name ilike '%' || term || '%'
        or u.email ilike '%' || term || '%'
      )
  ),
  page as (
    select b.*, count(*) over () as total
    from base b
    order by b.open_req desc, lower(coalesce(b.dn, b.em, '')), b.oid
    limit take offset skip
  )
  select
    pg.oid,
    pg.em,
    pg.dn,
    pg.rl,
    public.owner_cafe_count(pg.oid),
    coalesce((
      select e.tier
      from public.shop_claims c
      cross join lateral public.plan_effective(c.shop_id) e
      join public.plan_tiers t on t.code = e.tier
      where c.claimant_id = pg.oid and c.status = 'verified'
      order by t.sort_order desc
      limit 1
    ), 'starter'),
    pg.open_req,
    coalesce((
      select jsonb_agg(x.item order by x.nm, x.sid)
      from (
        select
          sh.name as nm,
          sh.id as sid,
          jsonb_build_object(
            'shop_id', sh.id,
            'name', sh.name,
            'shop_status', sh.status::text,
            'is_chain', sh.is_chain,
            'plan', jsonb_build_object(
              'tier', e.tier,
              'label', t.label,
              'state', e.state,
              'in_grace', e.in_grace,
              'subscription_id', e.subscription_id,
              'source', e.source,
              'starts_at', e.starts_at,
              'ends_at', e.ends_at,
              'grace_until', e.grace_until
            ),
            'limits', (
              select jsonb_object_agg(k, public.shop_limit(sh.id, k))
              from unnest(limit_keys) as k
            ),
            'usage', (
              select jsonb_object_agg(k, public.shop_usage(sh.id, k))
              from unnest(limit_keys) as k
            ),
            'pioneer', (
              select jsonb_build_object('id', pe.id, 'status', pe.status, 'free_until', pe.free_until)
              from public.pioneer_enrollments pe
              where pe.shop_id = sh.id
            )
          ) as item
        from public.shop_claims c
        join public.shops sh on sh.id = c.shop_id
        cross join lateral public.plan_effective(sh.id) e
        left join public.plan_tiers t on t.code = e.tier
        where c.claimant_id = pg.oid
          and c.status = 'verified'
      ) x
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(public.plan_admin_subscription_json(s.id) order by s.starts_at desc, s.id)
      from (
        select s2.id, s2.starts_at
        from public.owner_subscriptions s2
        where s2.owner_id = pg.oid
        order by s2.starts_at desc
        limit 50
      ) s
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(public.plan_admin_request_json(r.id) order by r.created_at desc)
      from public.plan_requests r
      where r.owner_id = pg.oid
        and r.status in ('open', 'contacted')
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', pe.id,
          'shop_id', pe.shop_id,
          'status', pe.status,
          'enrolled_at', pe.enrolled_at,
          'free_until', pe.free_until,
          'discount_pct', pe.discount_pct,
          'subscription_id', pe.subscription_id,
          'ended_at', pe.ended_at,
          'end_reason', pe.end_reason,
          'admin_notes', pe.admin_notes
        ) order by pe.enrolled_at desc)
      from public.pioneer_enrollments pe
      where pe.owner_id = pg.oid
    ), '[]'::jsonb),
    pg.total
  from page pg
  order by pg.open_req desc, lower(coalesce(pg.dn, pg.em, '')), pg.oid;
end;
$$;

comment on function public.admin_list_owner_subscriptions(text, uuid, integer, integer) is
  'Admin only. Per owner account: email, display name, verified cafes with effective plan, limits and usage, all subscriptions (with admin_notes), open plan requests and Pioneer enrollments. Owners with an open request first. p_query matches name or email.';

-- p_status: null or 'active' = open + contacted (default),
-- 'all', or one status.
create or replace function public.admin_list_plan_requests(
  p_status text default 'active',
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  request jsonb,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  want text := coalesce(nullif(btrim(p_status), ''), 'active');
  take integer := greatest(1, least(coalesce(p_limit, 50), 200));
  skip integer := greatest(0, coalesce(p_offset, 0));
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;
  if want not in ('active', 'all', 'open', 'contacted', 'approved', 'declined', 'cancelled') then
    raise exception 'Unknown request status filter.';
  end if;

  return query
  select public.plan_admin_request_json(x.id), x.total
  from (
    select r.id, r.created_at, count(*) over () as total
    from public.plan_requests r
    where want = 'all'
       or (want = 'active' and r.status in ('open', 'contacted'))
       or r.status = want
    order by r.created_at desc, r.id
    limit take offset skip
  ) x
  order by x.created_at desc, x.id;
end;
$$;

comment on function public.admin_list_plan_requests(text, integer, integer) is
  'Admin only. Plan upgrade requests, newest first, as {request jsonb, total_count}. p_status: active (open + contacted, default) | all | open | contacted | approved | declined | cancelled.';

-- ---------------------------------------------------------
-- Subscriptions
-- ---------------------------------------------------------

-- Create (p_subscription_id null) or override an existing
-- subscription. On override every argument replaces the stored
-- value except p_starts_at and p_shop_ids, where null keeps it.
-- p_shop_ids null on create = every cafe the owner verifiably owns.
create or replace function public.admin_assign_subscription(
  p_owner_id uuid,
  p_tier text,
  p_source text default 'comp',
  p_shop_ids uuid[] default null,
  p_starts_at timestamptz default null,
  p_ends_at timestamptz default null,
  p_grace_until timestamptz default null,
  p_locked_monthly_price numeric default null,
  p_discount_pct numeric default null,
  p_billing_ref text default null,
  p_notes text default null,
  p_subscription_id uuid default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  existing public.owner_subscriptions;
  saved public.owner_subscriptions;
  shop_ids uuid[];
  bad_shop uuid;
  v_starts timestamptz;
  v_billing text := public.plan_admin_text(p_billing_ref, 120, 'Billing reference');
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  tier_label text;
  cafe_names text;
  cafe_total integer;
  before jsonb;
  is_new boolean := p_subscription_id is null;
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;
  if p_owner_id is null or not exists (select 1 from auth.users u where u.id = p_owner_id) then
    raise exception 'Owner account was not found';
  end if;
  if p_tier is null or p_tier = 'starter' then
    raise exception 'Starter needs no subscription. Cancel the plan instead.';
  end if;
  select t.label into tier_label from public.plan_tiers t where t.code = p_tier;
  if tier_label is null then
    raise exception 'Plan was not found';
  end if;
  if p_source is null or p_source not in ('paid', 'comp', 'trial') then
    raise exception 'Source must be paid, comp or trial. Pioneer plans come from Pioneer enrollment.';
  end if;
  if p_locked_monthly_price is not null
     and (p_locked_monthly_price < 0 or p_locked_monthly_price > 1000000
          or p_locked_monthly_price <> round(p_locked_monthly_price, 2)) then
    raise exception 'Locked price must be from 0 to 1,000,000 with at most 2 decimals.';
  end if;
  if p_discount_pct is not null and (p_discount_pct < 0 or p_discount_pct > 100) then
    raise exception 'Discount must be from 0 to 100 percent.';
  end if;
  if v_notes is not null and char_length(v_notes) > 2000 then
    raise exception 'Notes can be at most 2000 characters.';
  end if;

  if not is_new then
    select * into existing
    from public.owner_subscriptions s
    where s.id = p_subscription_id
    for update;
    if existing.id is null then
      raise exception 'Subscription was not found';
    end if;
    if existing.owner_id <> p_owner_id then
      raise exception 'This subscription belongs to another account.';
    end if;
    if existing.status <> 'active' then
      raise exception 'This subscription was cancelled. Assign a new one instead.';
    end if;
    if existing.source = 'pioneer' then
      raise exception 'Pioneer subscriptions change through the Pioneer actions (extend, graduate, forfeit, revoke).';
    end if;
    before := public.plan_admin_subscription_json(existing.id);
  end if;

  v_starts := coalesce(p_starts_at, existing.starts_at, now());
  if p_ends_at is not null then
    if p_ends_at <= v_starts then
      raise exception 'End date must be after the start date.';
    end if;
    if p_ends_at <= now() then
      raise exception 'End date must be in the future. Use cancel to end a plan.';
    end if;
  end if;
  if p_grace_until is not null and (p_ends_at is null or p_grace_until < p_ends_at) then
    raise exception 'Grace end must be on or after the end date.';
  end if;

  -- Cafes: explicit list, the stored list (override), or every
  -- verified cafe of the owner (create).
  if p_shop_ids is not null then
    select coalesce(array_agg(distinct x), '{}'::uuid[]) into shop_ids
    from unnest(p_shop_ids) x where x is not null;
  elsif not is_new then
    select coalesce(array_agg(ss.shop_id), '{}'::uuid[]) into shop_ids
    from public.owner_subscription_shops ss where ss.subscription_id = existing.id;
  else
    select coalesce(array_agg(c.shop_id), '{}'::uuid[]) into shop_ids
    from public.shop_claims c
    where c.claimant_id = p_owner_id and c.status = 'verified';
  end if;

  if cardinality(shop_ids) = 0 then
    raise exception 'Choose at least one cafe this owner manages.';
  end if;
  if cardinality(shop_ids) > 500 then
    raise exception 'A subscription can cover at most 500 cafes.';
  end if;
  if p_shop_ids is not null or is_new then
    select x into bad_shop
    from unnest(shop_ids) x
    where not exists (
      select 1 from public.shop_claims c
      where c.shop_id = x and c.claimant_id = p_owner_id and c.status = 'verified'
    )
    limit 1;
    if bad_shop is not null then
      raise exception 'Cafe % is not managed by this owner.', bad_shop;
    end if;
  end if;

  if is_new then
    insert into public.owner_subscriptions (
      owner_id, tier, source, status, starts_at, ends_at, grace_until,
      locked_monthly_price, discount_pct, billing_ref, admin_notes, created_by
    )
    values (
      p_owner_id, p_tier, p_source, 'active', v_starts, p_ends_at, p_grace_until,
      p_locked_monthly_price, p_discount_pct, v_billing, v_notes, auth.uid()
    )
    returning * into saved;
  else
    update public.owner_subscriptions s
    set tier = p_tier,
        source = p_source,
        starts_at = v_starts,
        ends_at = p_ends_at,
        grace_until = p_grace_until,
        locked_monthly_price = p_locked_monthly_price,
        discount_pct = p_discount_pct,
        billing_ref = v_billing,
        admin_notes = v_notes
    where s.id = existing.id
    returning * into saved;
  end if;

  delete from public.owner_subscription_shops ss
  where ss.subscription_id = saved.id
    and not (ss.shop_id = any (shop_ids));
  insert into public.owner_subscription_shops (subscription_id, shop_id)
  select saved.id, x from unnest(shop_ids) x
  on conflict do nothing;

  perform public.admin_write_audit(
    case when is_new then 'subscription.assign' else 'subscription.update' end,
    'owner_subscription',
    saved.id::text,
    jsonb_build_object(
      'owner_id', saved.owner_id,
      'before', before,
      'after', public.plan_admin_subscription_json(saved.id)
    )
  );

  -- Tell the owner when a plan starts or its tier changes.
  if is_new or existing.tier is distinct from saved.tier then
    begin
      select count(*)::integer,
             string_agg(sh.name, ', ' order by sh.name) filter (where sh.rn <= 3)
        into cafe_total, cafe_names
      from (
        select s2.name, row_number() over (order by s2.name) as rn
        from public.shops s2 where s2.id = any (shop_ids)
      ) sh;
      perform public.notify(
        saved.owner_id,
        'plan.assigned',
        'owner',
        'Your plan is now ' || tier_label,
        'An admin set up ' || tier_label || ' for '
          || coalesce(cafe_names, 'your cafe')
          || case when cafe_total > 3 then ' and ' || (cafe_total - 3) || ' more' else '' end
          || case when saved.ends_at is not null
               then ', running until ' || public.plan_admin_date_label(saved.ends_at)
               else '' end
          || '. Open your owner desk to see what is included.',
        '/owner',
        jsonb_build_object('subscription_id', saved.id, 'tier', saved.tier, 'shop_ids', to_jsonb(shop_ids)),
        'plan.assign:' || saved.id || ':' || saved.tier
      );
    exception when others then
      raise warning 'admin_assign_subscription notification skipped for %: %', saved.id, sqlerrm;
    end;
  end if;

  return public.plan_admin_subscription_json(saved.id);
end;
$$;

comment on function public.admin_assign_subscription(uuid, text, text, uuid[], timestamptz, timestamptz, timestamptz, numeric, numeric, text, text, uuid) is
  'Admin only, audited (subscription.assign / subscription.update). Create or override a paid/comp/trial subscription for an owner and the cafes it covers (must be the owner''s verified cafes). Notifies the owner on create or tier change.';

-- Push ends_at later. Exactly one of p_ends_at / p_add_days
-- (days are added to the later of ends_at and now). A stored
-- grace_until moves by the same amount unless p_grace_until is given.
create or replace function public.admin_extend_subscription(
  p_subscription_id uuid,
  p_ends_at timestamptz default null,
  p_add_days integer default null,
  p_grace_until timestamptz default null,
  p_billing_ref text default null,
  p_note text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  sub public.owner_subscriptions;
  new_end timestamptz;
  new_grace timestamptz;
  v_billing text := public.plan_admin_text(p_billing_ref, 120, 'Billing reference');
  synced integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;
  if (p_ends_at is null) = (p_add_days is null) then
    raise exception 'Give either a new end date or a number of days to add.';
  end if;
  if p_add_days is not null and (p_add_days < 1 or p_add_days > 3650) then
    raise exception 'Days to add must be from 1 to 3650.';
  end if;

  select * into sub from public.owner_subscriptions s where s.id = p_subscription_id for update;
  if sub.id is null then
    raise exception 'Subscription was not found';
  end if;
  if sub.status <> 'active' then
    raise exception 'This subscription was cancelled. Assign a new one instead.';
  end if;
  if sub.ends_at is null then
    raise exception 'This subscription has no end date.';
  end if;

  new_end := coalesce(p_ends_at, greatest(sub.ends_at, now()) + make_interval(days => p_add_days));
  if new_end <= sub.ends_at then
    raise exception 'The new end date must be later than the current one.';
  end if;
  if new_end <= now() or new_end <= sub.starts_at then
    raise exception 'The new end date must be in the future.';
  end if;

  if p_grace_until is not null then
    if p_grace_until < new_end then
      raise exception 'Grace end must be on or after the end date.';
    end if;
    new_grace := p_grace_until;
  elsif sub.grace_until is not null then
    new_grace := sub.grace_until + (new_end - sub.ends_at);
  end if;

  update public.owner_subscriptions s
  set ends_at = new_end,
      grace_until = new_grace,
      billing_ref = coalesce(v_billing, s.billing_ref),
      admin_notes = public.plan_admin_append_note(s.admin_notes, p_note)
  where s.id = sub.id;

  if sub.source = 'pioneer' then
    synced := public.pioneer_sync_free_until(sub.id);
  end if;

  perform public.admin_write_audit(
    'subscription.extend',
    'owner_subscription',
    sub.id::text,
    jsonb_build_object(
      'owner_id', sub.owner_id,
      'ends_at_before', sub.ends_at,
      'ends_at_after', new_end,
      'grace_until_before', sub.grace_until,
      'grace_until_after', new_grace,
      'billing_ref', v_billing,
      'note', nullif(btrim(coalesce(p_note, '')), ''),
      'pioneer_rows_synced', synced
    )
  );

  return public.plan_admin_subscription_json(sub.id);
end;
$$;

comment on function public.admin_extend_subscription(uuid, timestamptz, integer, timestamptz, text, text) is
  'Admin only, audited (subscription.extend). Moves ends_at later (date or +days), shifts a stored grace_until, optional billing_ref and dated note. Pioneer subscriptions keep pioneer_enrollments.free_until in sync.';

-- Default: end now and let grace run (limits.grace_days).
-- p_immediate => true: status cancelled, Starter right away.
create or replace function public.admin_cancel_subscription(
  p_subscription_id uuid,
  p_reason text,
  p_immediate boolean default false
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  sub public.owner_subscriptions;
  reason text := public.plan_admin_text(p_reason, 500, 'Reason');
  immediate boolean := coalesce(p_immediate, false);
  new_end timestamptz;
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;
  if reason is null or char_length(reason) < 3 then
    raise exception 'Add a reason (3 to 500 characters).';
  end if;

  select * into sub from public.owner_subscriptions s where s.id = p_subscription_id for update;
  if sub.id is null then
    raise exception 'Subscription was not found';
  end if;
  if sub.status <> 'active' then
    raise exception 'This subscription is already cancelled.';
  end if;
  if sub.source = 'pioneer' and exists (
    select 1 from public.pioneer_enrollments pe
    where pe.subscription_id = sub.id and pe.status = 'active'
  ) then
    raise exception 'This is a Pioneer plan. Graduate, forfeit or revoke the Pioneer slot instead.';
  end if;

  -- A plan that has not started before this transaction (scheduled,
  -- or created in this same transaction) has nothing to wind down,
  -- and ends_at = now() would not be after starts_at.
  if not immediate and sub.starts_at >= now() then
    immediate := true;
  end if;

  if immediate then
    update public.owner_subscriptions s
    set status = 'cancelled',
        cancelled_at = now(),
        admin_notes = public.plan_admin_append_note(s.admin_notes, 'Cancelled: ' || reason)
    where s.id = sub.id;
  else
    if sub.ends_at is not null and sub.ends_at <= now() then
      raise exception 'This plan already ended on %. Cancel immediately to stop the grace period too.',
        public.plan_admin_date_label(sub.ends_at);
    end if;
    new_end := now();
    update public.owner_subscriptions s
    set ends_at = new_end,
        grace_until = null,
        admin_notes = public.plan_admin_append_note(s.admin_notes, 'Ended: ' || reason)
    where s.id = sub.id;
  end if;

  perform public.admin_write_audit(
    'subscription.cancel',
    'owner_subscription',
    sub.id::text,
    jsonb_build_object(
      'owner_id', sub.owner_id,
      'immediate', immediate,
      'reason', reason,
      'ends_at_before', sub.ends_at,
      'ends_at_after', coalesce(new_end, sub.ends_at),
      'grace_until_before', sub.grace_until
    )
  );

  return public.plan_admin_subscription_json(sub.id);
end;
$$;

comment on function public.admin_cancel_subscription(uuid, text, boolean) is
  'Admin only, audited (subscription.cancel). Default ends the plan now so the default grace runs; p_immediate cancels it outright (Starter now). Refuses Pioneer plans with an active slot.';

-- Transitions: open -> open|contacted|approved|declined,
-- contacted -> contacted|approved|declined. approved, declined and
-- cancelled (owner) are final. Same status = notes update.
create or replace function public.admin_handle_plan_request(
  p_request_id uuid,
  p_status text,
  p_admin_notes text default null,
  p_subscription_id uuid default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  req public.plan_requests;
  v_notes text := nullif(btrim(coalesce(p_admin_notes, '')), '');
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;
  if p_status is null or p_status not in ('open', 'contacted', 'approved', 'declined') then
    raise exception 'Status must be open, contacted, approved or declined.';
  end if;
  if v_notes is not null and char_length(v_notes) > 2000 then
    raise exception 'Notes can be at most 2000 characters.';
  end if;

  select * into req from public.plan_requests r where r.id = p_request_id for update;
  if req.id is null then
    raise exception 'Request was not found';
  end if;
  if req.status not in ('open', 'contacted') then
    raise exception 'This request is already %.', req.status;
  end if;
  if req.status = 'contacted' and p_status = 'open' then
    raise exception 'A contacted request cannot go back to open.';
  end if;
  if p_subscription_id is not null then
    if p_status <> 'approved' then
      raise exception 'Link a subscription only when approving.';
    end if;
    if not exists (
      select 1 from public.owner_subscriptions s
      where s.id = p_subscription_id and s.owner_id = req.owner_id
    ) then
      raise exception 'That subscription does not belong to this owner.';
    end if;
  end if;

  update public.plan_requests r
  set status = p_status,
      admin_notes = coalesce(v_notes, r.admin_notes),
      subscription_id = coalesce(p_subscription_id, r.subscription_id),
      handled_by = case when p_status = 'open' then r.handled_by else auth.uid() end,
      handled_at = case when p_status = 'open' then r.handled_at else now() end
  where r.id = req.id;

  perform public.admin_write_audit(
    'plan_request.' || p_status,
    'plan_request',
    req.id::text,
    jsonb_build_object(
      'owner_id', req.owner_id,
      'requested_tier', req.requested_tier,
      'status_before', req.status,
      'status_after', p_status,
      'subscription_id', p_subscription_id,
      'notes_changed', v_notes is not null
    )
  );

  return public.plan_admin_request_json(req.id);
end;
$$;

comment on function public.admin_handle_plan_request(uuid, text, text, uuid) is
  'Admin only, audited (plan_request.<status>). Move an owner upgrade request through open -> contacted -> approved | declined, with notes and an optional link to the owner''s subscription when approving.';

-- ---------------------------------------------------------
-- Pioneer
-- ---------------------------------------------------------

create or replace function public.admin_pioneer_overview()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  counts record;
  cfg jsonb;
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;

  select * into counts from public.pioneer_slot_counts();
  select ps.value into cfg from public.program_settings ps where ps.key = 'pioneer';

  return jsonb_build_object(
    'settings', coalesce(cfg, '{}'::jsonb),
    'slots_total', counts.slots_total,
    'slots_used', counts.slots_used,
    'slots_remaining', counts.slots_remaining,
    'enrollments', coalesce((
      select jsonb_agg(
          public.plan_admin_pioneer_json(x.id)
            || jsonb_build_object('slot_number', x.slot_number)
          order by x.holds desc, x.enrolled_at, x.id)
      from (
        select
          pe.id,
          pe.enrolled_at,
          pe.status in ('active', 'graduated') as holds,
          case when pe.status in ('active', 'graduated')
            then row_number() over (
              partition by pe.status in ('active', 'graduated')
              order by pe.enrolled_at, pe.id)
          end as slot_number
        from public.pioneer_enrollments pe
      ) x
    ), '[]'::jsonb)
  );
end;
$$;

comment on function public.admin_pioneer_overview() is
  'Admin only. Pioneer settings, slots_total / slots_used / slots_remaining (active + graduated hold a slot), and every enrollment with cafe, owner, subscription and slot_number.';

create or replace function public.admin_enroll_pioneer(
  p_shop_id uuid,
  p_free_days integer default null,
  p_discount_pct numeric default null,
  p_notes text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  cfg jsonb;
  pioneer_tier text;
  tier_label text;
  free_days integer;
  discount numeric;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  shop public.shops;
  owner_uid uuid;
  existing_status text;
  counts record;
  sub public.owner_subscriptions;
  sub_action text;
  new_end timestamptz;
  enrollment_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;

  -- Everything below runs under the global slot lock.
  perform public.pioneer_lock();

  select ps.value into cfg from public.program_settings ps where ps.key = 'pioneer';
  cfg := coalesce(cfg, '{}'::jsonb);
  if coalesce((cfg -> 'enabled') = 'true'::jsonb, false) is false then
    raise exception 'The Pioneer program is switched off.';
  end if;

  pioneer_tier := coalesce(cfg ->> 'tier', 'pro');
  select t.label into tier_label from public.plan_tiers t where t.code = pioneer_tier;
  if tier_label is null or pioneer_tier = 'starter' then
    raise exception 'The Pioneer plan setting (pioneer.tier) is not a paid plan.';
  end if;

  free_days := coalesce(p_free_days, public.plan_setting_int('pioneer', 'free_days', 365));
  if free_days < 1 or free_days > 3650 then
    raise exception 'Free days must be from 1 to 3650.';
  end if;

  discount := p_discount_pct;
  if discount is null and jsonb_typeof(cfg -> 'discount_pct') = 'number' then
    discount := (cfg ->> 'discount_pct')::numeric;
  end if;
  if discount is not null and (discount < 0 or discount > 100) then
    raise exception 'Discount must be from 0 to 100 percent.';
  end if;
  if v_notes is not null and char_length(v_notes) > 2000 then
    raise exception 'Notes can be at most 2000 characters.';
  end if;

  select * into shop from public.shops s where s.id = p_shop_id for share;
  if shop.id is null then
    raise exception 'Cafe was not found';
  end if;
  if shop.status::text <> 'approved' then
    raise exception 'Only listed (approved) cafes can be Pioneers.';
  end if;

  -- Lock the claim so a transfer or removal cannot slip in.
  select c.claimant_id into owner_uid
  from public.shop_claims c
  where c.shop_id = shop.id and c.status = 'verified'
  order by c.reviewed_at desc nulls last
  limit 1
  for share;
  if owner_uid is null then
    raise exception 'This cafe has no verified owner yet.';
  end if;

  select pe.status into existing_status
  from public.pioneer_enrollments pe where pe.shop_id = shop.id;
  if existing_status is not null then
    raise exception 'This cafe already has a Pioneer record (%).', existing_status;
  end if;

  if coalesce((cfg -> 'exclude_big_chains') = 'true'::jsonb, true) and coalesce(shop.is_chain, false) then
    raise exception 'National chains cannot be Pioneers.';
  end if;

  if coalesce((cfg -> 'one_per_owner') = 'true'::jsonb, true) and exists (
    select 1 from public.pioneer_enrollments pe
    where pe.owner_id = owner_uid and pe.status in ('active', 'graduated')
  ) then
    raise exception 'This owner already has a Pioneer slot.';
  end if;

  select * into counts from public.pioneer_slot_counts();
  if counts.slots_used >= counts.slots_total then
    raise exception 'All % Pioneer slots are taken.', counts.slots_total;
  end if;

  -- Reuse the owner's running Pioneer subscription (same tier), else
  -- start one. Pioneer subscriptions always have an end date.
  select * into sub
  from public.owner_subscriptions s
  where s.owner_id = owner_uid
    and s.source = 'pioneer'
    and s.status = 'active'
    and s.tier = pioneer_tier
    and s.starts_at <= now()
    and s.ends_at > now()
  order by s.ends_at desc
  limit 1
  for update;

  new_end := now() + make_interval(days => free_days);
  if sub.id is not null then
    new_end := greatest(sub.ends_at, new_end);
    update public.owner_subscriptions s
    set ends_at = new_end,
        grace_until = case when s.grace_until is null then null
                           else s.grace_until + (new_end - s.ends_at) end
    where s.id = sub.id
    returning * into sub;
    sub_action := 'extended';
  else
    insert into public.owner_subscriptions (
      owner_id, tier, source, status, starts_at, ends_at, admin_notes, created_by
    )
    values (
      owner_uid, pioneer_tier, 'pioneer', 'active', now(), new_end,
      'Pioneer Partner: ' || shop.name, auth.uid()
    )
    returning * into sub;
    sub_action := 'created';
  end if;

  insert into public.owner_subscription_shops (subscription_id, shop_id)
  values (sub.id, shop.id)
  on conflict do nothing;

  insert into public.pioneer_enrollments (
    shop_id, owner_id, status, enrolled_at, free_until, discount_pct,
    subscription_id, admin_notes, created_by
  )
  values (
    shop.id, owner_uid, 'active', now(), sub.ends_at, discount,
    sub.id, v_notes, auth.uid()
  )
  returning id into enrollment_id;

  perform public.pioneer_sync_free_until(sub.id);

  perform public.admin_write_audit(
    'pioneer.enroll',
    'pioneer_enrollment',
    enrollment_id::text,
    jsonb_build_object(
      'shop_id', shop.id,
      'shop_name', shop.name,
      'owner_id', owner_uid,
      'free_days', free_days,
      'free_until', sub.ends_at,
      'discount_pct', discount,
      'subscription_id', sub.id,
      'subscription_action', sub_action,
      'tier', pioneer_tier,
      'slots_used_after', counts.slots_used + 1,
      'slots_total', counts.slots_total
    )
  );

  begin
    perform public.notify(
      owner_uid,
      'plan.pioneer_enrolled',
      'owner',
      'You''re a Pioneer Partner',
      coalesce(nullif(btrim(shop.name), ''), 'Your cafe') || ' gets ' || tier_label
        || ' free until ' || public.plan_admin_date_label(sub.ends_at)
        || '. Open your owner desk to see what is included.',
      '/owner',
      jsonb_build_object(
        'enrollment_id', enrollment_id,
        'shop_id', shop.id,
        'shop_name', shop.name,
        'subscription_id', sub.id,
        'free_until', sub.ends_at
      ),
      'pioneer.enroll:' || enrollment_id
    );
  exception when others then
    raise warning 'admin_enroll_pioneer notification skipped for %: %', enrollment_id, sqlerrm;
  end;

  return jsonb_build_object(
    'enrollment', public.plan_admin_pioneer_json(enrollment_id),
    'subscription_action', sub_action,
    'slots_total', counts.slots_total,
    'slots_used', counts.slots_used + 1,
    'slots_remaining', greatest(counts.slots_total - counts.slots_used - 1, 0)
  );
end;
$$;

comment on function public.admin_enroll_pioneer(uuid, integer, numeric, text) is
  'Admin only, audited (pioneer.enroll). Under one global advisory lock: program on, cafe approved with a verified owner, no Pioneer record yet, not a national chain (pioneer.exclude_big_chains), one slot per owner (pioneer.one_per_owner), slots_used < slots_total. Creates or extends the owner''s Pioneer subscription (tier pioneer.tier, ends now + free days) and keeps free_until equal to its ends_at. Notifies the owner.';

-- Set the free period end: exactly one of p_free_until / p_add_days
-- (days are added to the later of free_until and now). Longer or
-- shorter, but in the future. Moves the subscription ends_at too.
create or replace function public.admin_extend_pioneer(
  p_shop_id uuid,
  p_free_until timestamptz default null,
  p_add_days integer default null,
  p_notes text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  pe public.pioneer_enrollments;
  sub public.owner_subscriptions;
  new_end timestamptz;
  sub_action text := 'updated';
  cfg_tier text;
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;
  if (p_free_until is null) = (p_add_days is null) then
    raise exception 'Give either a new end date or a number of days to add.';
  end if;
  if p_add_days is not null and (p_add_days < 1 or p_add_days > 3650) then
    raise exception 'Days to add must be from 1 to 3650.';
  end if;

  select * into pe from public.pioneer_enrollments x where x.shop_id = p_shop_id for update;
  if pe.id is null then
    raise exception 'This cafe is not a Pioneer.';
  end if;
  if pe.status <> 'active' then
    raise exception 'This Pioneer slot already ended (%).', pe.status;
  end if;
  if not exists (
    select 1 from public.shop_claims c
    where c.shop_id = pe.shop_id and c.claimant_id = pe.owner_id and c.status = 'verified'
  ) then
    raise exception 'The enrolled owner no longer manages this cafe. Forfeit the slot instead.';
  end if;

  new_end := coalesce(p_free_until, greatest(pe.free_until, now()) + make_interval(days => p_add_days));
  if new_end <= now() or new_end <= pe.enrolled_at then
    raise exception 'The new end date must be in the future.';
  end if;

  if pe.subscription_id is not null then
    select * into sub from public.owner_subscriptions s where s.id = pe.subscription_id for update;
  end if;

  if sub.id is null or sub.status <> 'active' or sub.source <> 'pioneer' or sub.starts_at >= new_end then
    -- No usable subscription: start a fresh Pioneer one for this cafe.
    select coalesce(ps.value ->> 'tier', 'pro') into cfg_tier
    from public.program_settings ps where ps.key = 'pioneer';
    insert into public.owner_subscriptions (
      owner_id, tier, source, status, starts_at, ends_at, admin_notes, created_by
    )
    values (
      pe.owner_id, coalesce(sub.tier, cfg_tier, 'pro'), 'pioneer', 'active', now(), new_end,
      'Pioneer Partner (re-linked on extend)', auth.uid()
    )
    returning * into sub;
    insert into public.owner_subscription_shops (subscription_id, shop_id)
    values (sub.id, pe.shop_id)
    on conflict do nothing;
    update public.pioneer_enrollments x set subscription_id = sub.id where x.id = pe.id;
    sub_action := 'created';
  else
    update public.owner_subscriptions s
    set ends_at = new_end,
        grace_until = case when s.grace_until is null then null
                           else s.grace_until + (new_end - s.ends_at) end
    where s.id = sub.id;
    insert into public.owner_subscription_shops (subscription_id, shop_id)
    values (sub.id, pe.shop_id)
    on conflict do nothing;
  end if;

  update public.pioneer_enrollments x
  set admin_notes = public.plan_admin_append_note(x.admin_notes, p_notes)
  where x.id = pe.id
    and nullif(btrim(coalesce(p_notes, '')), '') is not null;

  perform public.pioneer_sync_free_until(sub.id);

  perform public.admin_write_audit(
    'pioneer.extend',
    'pioneer_enrollment',
    pe.id::text,
    jsonb_build_object(
      'shop_id', pe.shop_id,
      'owner_id', pe.owner_id,
      'free_until_before', pe.free_until,
      'free_until_after', new_end,
      'subscription_id', sub.id,
      'subscription_action', sub_action,
      'note', nullif(btrim(coalesce(p_notes, '')), '')
    )
  );

  return public.plan_admin_pioneer_json(pe.id);
end;
$$;

comment on function public.admin_extend_pioneer(uuid, timestamptz, integer, text) is
  'Admin only, audited (pioneer.extend). Sets a new free_until (date or +days, must be in the future) and moves the Pioneer subscription ends_at with it. Shared Pioneer subscriptions move every active Pioneer on them.';

-- graduated | forfeited | revoked. Ends the covering subscription now
-- (grace then runs). forfeited and revoked free the slot.
create or replace function public.admin_end_pioneer(
  p_shop_id uuid,
  p_status text,
  p_reason text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  pe public.pioneer_enrollments;
  sub public.owner_subscriptions;
  split_sub public.owner_subscriptions;
  reason text := public.plan_admin_text(p_reason, 280, 'Reason');
  new_end timestamptz;
  final_end timestamptz;
  sub_action text := 'unchanged';
  shared boolean := false;
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;
  if p_status is null or p_status not in ('graduated', 'forfeited', 'revoked') then
    raise exception 'Status must be graduated, forfeited or revoked.';
  end if;
  if reason is null or char_length(reason) < 3 then
    raise exception 'Add a reason (3 to 280 characters).';
  end if;

  perform public.pioneer_lock();

  select * into pe from public.pioneer_enrollments x where x.shop_id = p_shop_id for update;
  if pe.id is null then
    raise exception 'This cafe is not a Pioneer.';
  end if;
  if pe.status <> 'active' then
    raise exception 'This Pioneer slot already ended (%).', pe.status;
  end if;

  if pe.subscription_id is not null then
    select * into sub from public.owner_subscriptions s where s.id = pe.subscription_id for update;
  end if;

  if sub.id is not null and sub.status = 'active' then
    final_end := sub.ends_at;
    if sub.ends_at is null or sub.ends_at > now() then
      if sub.starts_at >= now() then
        raise exception 'This Pioneer plan started in this same transaction. Roll the transaction back instead.';
      end if;
      new_end := now();
      shared := exists (
        select 1 from public.pioneer_enrollments o
        where o.subscription_id = sub.id and o.status = 'active' and o.id <> pe.id
      );
      if shared then
        -- Other Pioneers keep the shared subscription; this cafe moves
        -- to its own copy that ends now, so it still gets grace.
        insert into public.owner_subscriptions (
          owner_id, tier, source, status, starts_at, ends_at, admin_notes, created_by
        )
        values (
          sub.owner_id, sub.tier, 'pioneer', 'active', sub.starts_at, new_end,
          'Split from ' || sub.id || ' when the Pioneer slot ended', auth.uid()
        )
        returning * into split_sub;
        delete from public.owner_subscription_shops ss
        where ss.subscription_id = sub.id and ss.shop_id = pe.shop_id;
        insert into public.owner_subscription_shops (subscription_id, shop_id)
        values (split_sub.id, pe.shop_id)
        on conflict do nothing;
        update public.pioneer_enrollments x set subscription_id = split_sub.id where x.id = pe.id;
        sub_action := 'split';
      else
        update public.owner_subscriptions s
        set ends_at = new_end,
            grace_until = null
        where s.id = sub.id;
        sub_action := 'ended';
      end if;
      final_end := new_end;
    end if;
  end if;

  update public.pioneer_enrollments x
  set status = p_status,
      ended_at = now(),
      end_reason = reason,
      free_until = case when final_end is not null and final_end > x.enrolled_at
                        then final_end else x.free_until end
  where x.id = pe.id;

  perform public.admin_write_audit(
    'pioneer.' || p_status,
    'pioneer_enrollment',
    pe.id::text,
    jsonb_build_object(
      'shop_id', pe.shop_id,
      'owner_id', pe.owner_id,
      'reason', reason,
      'free_until_before', pe.free_until,
      'subscription_id', coalesce(split_sub.id, sub.id),
      'shared_subscription_id', case when shared then sub.id end,
      'subscription_action', sub_action,
      'ends_at_after', final_end,
      'frees_slot', p_status in ('forfeited', 'revoked')
    )
  );

  return public.plan_admin_pioneer_json(pe.id);
end;
$$;

comment on function public.admin_end_pioneer(uuid, text, text) is
  'Admin only, audited (pioneer.graduated | pioneer.forfeited | pioneer.revoked). Ends an active Pioneer slot with a reason; the covering subscription ends now and the default grace runs. forfeited / revoked free the slot, graduated keeps it.';

-- ---------------------------------------------------------
-- Claims page
-- ---------------------------------------------------------

-- Verify a pending claim and, optionally, enroll the cafe as a
-- Pioneer in the same transaction: if enrollment fails, the
-- verification is rolled back too.
create or replace function public.admin_verify_claim(
  p_claim_id uuid,
  p_enroll_pioneer boolean default false,
  p_free_days integer default null,
  p_discount_pct numeric default null,
  p_notes text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  verified public.shop_claims;
  pioneer jsonb;
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;

  -- Audited inside (claim.verified); its trigger notifies the owner.
  verified := public.moderate_shop_claim(p_claim_id, 'verified', null);

  if coalesce(p_enroll_pioneer, false) then
    -- Audited inside (pioneer.enroll); notifies the owner.
    pioneer := public.admin_enroll_pioneer(verified.shop_id, p_free_days, p_discount_pct, p_notes);
  end if;

  return jsonb_build_object(
    'claim', to_jsonb(verified),
    'pioneer', pioneer
  );
end;
$$;

comment on function public.admin_verify_claim(uuid, boolean, integer, numeric, text) is
  'Admin only. moderate_shop_claim(claim, verified) plus, when p_enroll_pioneer, admin_enroll_pioneer for the cafe in the same transaction. Audit rows come from the two wrapped functions.';

create or replace function public.admin_claim_context(p_claim_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  claim public.shop_claims;
  shop public.shops;
  counts record;
  cfg jsonb;
  reasons text[] := '{}';
  other_owner uuid;
  shop_pioneer jsonb;
  claimant_slot boolean;
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;

  select * into claim from public.shop_claims c where c.id = p_claim_id;
  if claim.id is null then
    raise exception 'Claim was not found';
  end if;
  select * into shop from public.shops s where s.id = claim.shop_id;
  select * into counts from public.pioneer_slot_counts();
  select ps.value into cfg from public.program_settings ps where ps.key = 'pioneer';
  cfg := coalesce(cfg, '{}'::jsonb);

  select c.claimant_id into other_owner
  from public.shop_claims c
  where c.shop_id = claim.shop_id and c.status = 'verified' and c.claimant_id <> claim.claimant_id
  limit 1;

  select public.plan_admin_pioneer_json(pe.id) into shop_pioneer
  from public.pioneer_enrollments pe where pe.shop_id = claim.shop_id;

  claimant_slot := exists (
    select 1 from public.pioneer_enrollments pe
    where pe.owner_id = claim.claimant_id and pe.status in ('active', 'graduated')
  );

  -- Pioneer eligibility if this claim were verified now.
  if coalesce((cfg -> 'enabled') = 'true'::jsonb, false) is false then
    reasons := array_append(reasons, 'program_disabled');
  end if;
  if counts.slots_remaining <= 0 then
    reasons := array_append(reasons, 'no_slots');
  end if;
  if shop.status::text is distinct from 'approved' then
    reasons := array_append(reasons, 'shop_not_approved');
  end if;
  if claim.status = 'rejected' then
    reasons := array_append(reasons, 'claim_rejected');
  end if;
  if other_owner is not null then
    reasons := array_append(reasons, 'shop_has_other_owner');
  end if;
  if shop_pioneer is not null then
    reasons := array_append(reasons, 'already_enrolled');
  end if;
  if coalesce((cfg -> 'exclude_big_chains') = 'true'::jsonb, true) and coalesce(shop.is_chain, false) then
    reasons := array_append(reasons, 'big_chain');
  end if;
  if coalesce((cfg -> 'one_per_owner') = 'true'::jsonb, true) and claimant_slot then
    reasons := array_append(reasons, 'owner_has_slot');
  end if;

  return jsonb_build_object(
    'claim_id', claim.id,
    'claim_status', claim.status,
    'shop_id', shop.id,
    'shop_name', shop.name,
    'shop_status', shop.status::text,
    'is_chain', coalesce(shop.is_chain, false),
    'claimant_id', claim.claimant_id,
    'claimant_email', (select u.email::text from auth.users u where u.id = claim.claimant_id),
    'claimant_display_name', (
      select nullif(btrim(coalesce(p.display_name, '')), '')
      from public.profiles p where p.id = claim.claimant_id
    ),
    'claimant_verified_cafe_count', public.owner_cafe_count(claim.claimant_id),
    'other_cafes', coalesce((
      select jsonb_agg(jsonb_build_object(
          'claim_id', c.id,
          'claim_status', c.status,
          'shop_id', s.id,
          'name', s.name,
          'shop_status', s.status::text,
          'is_chain', coalesce(s.is_chain, false),
          'pioneer_status', (select pe.status from public.pioneer_enrollments pe where pe.shop_id = s.id),
          'plan_tier', case when c.status = 'verified'
            then (select e.tier from public.plan_effective(s.id) e) end
        ) order by c.status = 'verified' desc, s.name)
      from public.shop_claims c
      join public.shops s on s.id = c.shop_id
      where c.claimant_id = claim.claimant_id
        and c.shop_id <> claim.shop_id
        and c.status in ('verified', 'pending')
    ), '[]'::jsonb),
    'claimant_has_pioneer_slot', claimant_slot,
    'shop_pioneer', shop_pioneer,
    'pioneer', jsonb_build_object(
      'enabled', coalesce((cfg -> 'enabled') = 'true'::jsonb, false),
      'tier', cfg ->> 'tier',
      'free_days', public.plan_setting_int('pioneer', 'free_days', 365),
      'discount_pct', cfg -> 'discount_pct',
      'exclude_big_chains', coalesce((cfg -> 'exclude_big_chains') = 'true'::jsonb, true),
      'one_per_owner', coalesce((cfg -> 'one_per_owner') = 'true'::jsonb, true),
      'slots_total', counts.slots_total,
      'slots_used', counts.slots_used,
      'slots_remaining', counts.slots_remaining
    ),
    'pioneer_eligible', cardinality(reasons) = 0,
    'pioneer_ineligible_reasons', to_jsonb(reasons)
  );
end;
$$;

comment on function public.admin_claim_context(uuid) is
  'Admin only. For the claims page: claimant email / name, their other verified and pending cafes, is_chain, the cafe''s Pioneer record, Pioneer settings and remaining slots, and whether enrolling on verify would pass (pioneer_ineligible_reasons).';

-- ---------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------
revoke all on function public.plan_admin_text(text, integer, text) from public, anon, authenticated;
revoke all on function public.plan_admin_grace(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.plan_admin_date_label(timestamptz) from public, anon, authenticated;
revoke all on function public.plan_admin_append_note(text, text) from public, anon, authenticated;
revoke all on function public.plan_admin_subscription_json(uuid) from public, anon, authenticated;
revoke all on function public.plan_admin_tier_json(text) from public, anon, authenticated;
revoke all on function public.plan_admin_request_json(uuid) from public, anon, authenticated;
revoke all on function public.plan_admin_pioneer_json(uuid) from public, anon, authenticated;
revoke all on function public.plan_admin_setting_value(text, text, jsonb) from public, anon, authenticated;
revoke all on function public.pioneer_lock() from public, anon, authenticated;
revoke all on function public.pioneer_slot_counts() from public, anon, authenticated;
revoke all on function public.pioneer_sync_free_until(uuid) from public, anon, authenticated;

revoke all on function public.admin_list_plan_tiers() from public, anon;
revoke all on function public.admin_update_plan_tier(text, text, numeric, text, jsonb, jsonb, boolean) from public, anon;
revoke all on function public.admin_list_program_settings() from public, anon;
revoke all on function public.admin_set_program_setting(text, jsonb) from public, anon;
revoke all on function public.admin_list_owner_subscriptions(text, uuid, integer, integer) from public, anon;
revoke all on function public.admin_list_plan_requests(text, integer, integer) from public, anon;
revoke all on function public.admin_assign_subscription(uuid, text, text, uuid[], timestamptz, timestamptz, timestamptz, numeric, numeric, text, text, uuid) from public, anon;
revoke all on function public.admin_extend_subscription(uuid, timestamptz, integer, timestamptz, text, text) from public, anon;
revoke all on function public.admin_cancel_subscription(uuid, text, boolean) from public, anon;
revoke all on function public.admin_handle_plan_request(uuid, text, text, uuid) from public, anon;
revoke all on function public.admin_pioneer_overview() from public, anon;
revoke all on function public.admin_enroll_pioneer(uuid, integer, numeric, text) from public, anon;
revoke all on function public.admin_extend_pioneer(uuid, timestamptz, integer, text) from public, anon;
revoke all on function public.admin_end_pioneer(uuid, text, text) from public, anon;
revoke all on function public.admin_verify_claim(uuid, boolean, integer, numeric, text) from public, anon;
revoke all on function public.admin_claim_context(uuid) from public, anon;

grant execute on function public.admin_list_plan_tiers() to authenticated;
grant execute on function public.admin_update_plan_tier(text, text, numeric, text, jsonb, jsonb, boolean) to authenticated;
grant execute on function public.admin_list_program_settings() to authenticated;
grant execute on function public.admin_set_program_setting(text, jsonb) to authenticated;
grant execute on function public.admin_list_owner_subscriptions(text, uuid, integer, integer) to authenticated;
grant execute on function public.admin_list_plan_requests(text, integer, integer) to authenticated;
grant execute on function public.admin_assign_subscription(uuid, text, text, uuid[], timestamptz, timestamptz, timestamptz, numeric, numeric, text, text, uuid) to authenticated;
grant execute on function public.admin_extend_subscription(uuid, timestamptz, integer, timestamptz, text, text) to authenticated;
grant execute on function public.admin_cancel_subscription(uuid, text, boolean) to authenticated;
grant execute on function public.admin_handle_plan_request(uuid, text, text, uuid) to authenticated;
grant execute on function public.admin_pioneer_overview() to authenticated;
grant execute on function public.admin_enroll_pioneer(uuid, integer, numeric, text) to authenticated;
grant execute on function public.admin_extend_pioneer(uuid, timestamptz, integer, text) to authenticated;
grant execute on function public.admin_end_pioneer(uuid, text, text) to authenticated;
grant execute on function public.admin_verify_claim(uuid, boolean, integer, numeric, text) to authenticated;
grant execute on function public.admin_claim_context(uuid) to authenticated;

notify pgrst, 'reload schema';
