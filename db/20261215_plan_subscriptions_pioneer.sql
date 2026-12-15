-- =========================================================
-- KapéDoko — Plans, owner subscriptions, Pioneer slots, settings
-- =========================================================
-- Ticket #78 (plan task T1.1, docs/plans/freemium-alignment.md).
-- Data model only: no entitlement functions, no RPCs, no UI.
--
-- Run AFTER 20261213_loyalty_rpcs_admin.sql. Needs:
--   is_admin()                 20260928_favorites_profiles_moderation.sql
--   shops, shop_claims         20260930_cafe_owners_catalog.sql
--   badge_awards               20261113_badge_awards.sql
--   shops.is_chain             20261210_shop_is_chain.sql (read by later RPCs)
--   loyalty_cards              20261212_loyalty_cards.sql
-- Safe to re-run. Additive only: new tables, one new trigger
-- function, one new nullable column on loyalty_cards. No existing
-- table, function, policy, or row is changed or dropped.
--
-- Tables
--   plan_tiers                   starter / pro / chain catalog (config, admin-edited)
--   program_settings             key -> jsonb settings (pioneer, limits, chain, stamp_cards)
--   owner_subscriptions          a plan held by an owner account, with dates
--   owner_subscription_shops     cafes a subscription covers
--   plan_requests                owner "upgrade" requests (manual sales queue)
--   pioneer_enrollments          one row per Pioneer cafe (shop_id unique)
--   plan_downgrade_card_choices  cards the owner keeps during a downgrade grace
--   loyalty_cards.plan_inactive_at  card switched off by a downgrade
--
-- Starter is implicit: an owner with no subscription in force is
-- on Starter. Effective tier, grace and expiry are derived from the
-- dates at read time (T1.2); status here is admin intent only.
-- A subscription only covers a cafe while its owner_id is still that
-- cafe's verified owner (shop_claims), same rule as shop_staff;
-- that check lives in the entitlement functions, not here.
--
-- Reads
--   Owners read only their own rows (owner_id = auth.uid(), or
--   through their own subscription). Admins read everything through
--   is_admin(). plan_tiers and program_settings are admin-only for
--   direct reads; owners get the catalog from get_plan_catalog (T1.2).
--   admin_notes / created_by / updated_by / handled_by are not
--   granted to any API role (same as loyalty_cards.created_by):
--   admin screens read them through security definer RPCs (T1.4).
--
-- Writes
--   None for anon or authenticated, admins included. Every write
--   goes through security definer RPCs (set search_path = public)
--   added in later tickets, and those RPCs call admin_write_audit.
--   RLS is enabled AND forced on every new table. Seeds below run
--   as the migration role (postgres on Supabase bypasses RLS, which
--   the existing forced shop_claims RPCs already rely on).
--
-- Downgrade card choice
--   loyalty_cards already has enabled + cancelled_at, but both mean
--   "ended" (loyalty_card_state returns 'ended', owners can never
--   turn enabled back on, and admins use enabled=false to pause a
--   card). Reusing them would lose the difference between "paused
--   by plan" and "ended or paused by admin", so an upgrade could not
--   safely restore cards. A separate nullable plan_inactive_at is
--   added instead; card data, enrollments and stamps are untouched.
--   Nothing reads it yet: loyalty_card_state, the counter RPCs and
--   the public read policy start honouring it in T1.3.
--
-- Limits convention (plan_tiers.limits)
--   Every tier lists every key. A number is the cap; JSON null means
--   unlimited. Keys: stamp_cards (active cards), cashier_seats,
--   gallery_photos, monthly_redemptions (soft; null until a number
--   is decided).
--
-- ---------------------------------------------------------
-- Rollback (run in one transaction; drops data in these tables):
--   begin;
--   drop table if exists public.plan_downgrade_card_choices;
--   drop table if exists public.pioneer_enrollments;
--   drop table if exists public.plan_requests;
--   drop table if exists public.owner_subscription_shops;
--   drop table if exists public.owner_subscriptions;
--   drop table if exists public.program_settings;
--   drop table if exists public.plan_tiers;
--   drop function if exists public.plan_tables_before_write();
--   drop index if exists public.loyalty_cards_plan_inactive_idx;
--   alter table public.loyalty_cards drop column if exists plan_inactive_at;
--   notify pgrst, 'reload schema';
--   commit;
-- Do not roll back once T1.2+ functions exist that reference
-- these tables; drop those first.
-- =========================================================

-- --- updated_at handling ---
-- Same pattern as the per-table *_before_write triggers elsewhere:
-- created_at is kept on update, updated_at and updated_by are set
-- on every write. Every table using it has all three columns.
create or replace function public.plan_tables_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'INSERT' then
    new.created_at := coalesce(new.created_at, now());
  else
    new.created_at := old.created_at;
  end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;

-- --- plan_tiers ---
create table if not exists public.plan_tiers (
  code text primary key,
  label text not null,
  monthly_price numeric(10, 2),
  currency text not null default 'PHP',
  features jsonb not null default '{}'::jsonb,
  limits jsonb not null default '{}'::jsonb,
  sort_order integer not null default 0,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.plan_tiers is
  'Plan catalog (starter, pro, chain). Config, not code: admins edit label, price, features and limits through RPCs.';
comment on column public.plan_tiers.monthly_price is
  'Base monthly price. Null = not set yet (owners see "coming soon").';
comment on column public.plan_tiers.features is
  'Feature flags, every value boolean. Keys line up with shop_placements.features where they overlap (featured_photos, ad_poster, theme, analytics).';
comment on column public.plan_tiers.limits is
  'Caps per key: a non-negative integer, or JSON null for unlimited. Every tier lists every key.';

alter table public.plan_tiers drop constraint if exists plan_tiers_code_shape;
alter table public.plan_tiers add constraint plan_tiers_code_shape
  check (code ~ '^[a-z][a-z0-9_]{1,30}$');

alter table public.plan_tiers drop constraint if exists plan_tiers_label_len;
alter table public.plan_tiers add constraint plan_tiers_label_len
  check (char_length(btrim(label)) between 2 and 40);

alter table public.plan_tiers drop constraint if exists plan_tiers_price;
alter table public.plan_tiers add constraint plan_tiers_price
  check (monthly_price is null or monthly_price >= 0);

alter table public.plan_tiers drop constraint if exists plan_tiers_currency;
alter table public.plan_tiers add constraint plan_tiers_currency
  check (currency ~ '^[A-Z]{3}$');

-- Strict mode so arrays are not unwrapped; silent so a non-object
-- just fails the jsonb_typeof half instead of raising.
alter table public.plan_tiers drop constraint if exists plan_tiers_features_shape;
alter table public.plan_tiers add constraint plan_tiers_features_shape
  check (
    jsonb_typeof(features) = 'object'
    and not jsonb_path_exists(features, 'strict $.* ? (@.type() != "boolean")', '{}'::jsonb, true)
  );

alter table public.plan_tiers drop constraint if exists plan_tiers_limits_shape;
alter table public.plan_tiers add constraint plan_tiers_limits_shape
  check (
    jsonb_typeof(limits) = 'object'
    and not jsonb_path_exists(
      limits,
      'strict $.* ? (@.type() != "null" && (@.type() != "number" || @ < 0 || @.floor() != @))',
      '{}'::jsonb,
      true
    )
  );

drop trigger if exists plan_tiers_before_write on public.plan_tiers;
create trigger plan_tiers_before_write
  before insert or update on public.plan_tiers
  for each row execute procedure public.plan_tables_before_write();

-- --- program_settings ---
create table if not exists public.program_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  description text,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.program_settings is
  'Program settings as key -> jsonb object: pioneer, limits, chain, stamp_cards. Admin-edited through RPCs.';

alter table public.program_settings drop constraint if exists program_settings_key_shape;
alter table public.program_settings add constraint program_settings_key_shape
  check (key ~ '^[a-z][a-z0-9_]{1,40}$');

alter table public.program_settings drop constraint if exists program_settings_value_object;
alter table public.program_settings add constraint program_settings_value_object
  check (jsonb_typeof(value) = 'object');

alter table public.program_settings drop constraint if exists program_settings_description_len;
alter table public.program_settings add constraint program_settings_description_len
  check (description is null or char_length(description) <= 280);

drop trigger if exists program_settings_before_write on public.program_settings;
create trigger program_settings_before_write
  before insert or update on public.program_settings
  for each row execute procedure public.plan_tables_before_write();

-- --- owner_subscriptions ---
create table if not exists public.owner_subscriptions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  tier text not null references public.plan_tiers (code) on update cascade on delete restrict,
  source text not null,
  status text not null default 'active',
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  grace_until timestamptz,
  locked_monthly_price numeric(10, 2),
  discount_pct numeric(5, 2),
  billing_ref text,
  admin_notes text,
  cancelled_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.owner_subscriptions is
  'A plan held by an owner account. In force from starts_at to ends_at (null = open-ended), then grace to grace_until, then Starter. Derived on read; status is admin intent only.';
comment on column public.owner_subscriptions.source is
  'pioneer | paid | comp | trial.';
comment on column public.owner_subscriptions.status is
  'active (dates decide) | cancelled (admin stopped it; cancelled_at set).';
comment on column public.owner_subscriptions.locked_monthly_price is
  'Optional price locked for this owner, overriding plan_tiers.monthly_price.';
comment on column public.owner_subscriptions.admin_notes is
  'Admin-only. Not granted to API roles; read through admin RPCs.';

alter table public.owner_subscriptions drop constraint if exists owner_subscriptions_source;
alter table public.owner_subscriptions add constraint owner_subscriptions_source
  check (source in ('pioneer', 'paid', 'comp', 'trial'));

alter table public.owner_subscriptions drop constraint if exists owner_subscriptions_status;
alter table public.owner_subscriptions add constraint owner_subscriptions_status
  check (status in ('active', 'cancelled'));

alter table public.owner_subscriptions drop constraint if exists owner_subscriptions_cancelled;
alter table public.owner_subscriptions add constraint owner_subscriptions_cancelled
  check ((status = 'cancelled') = (cancelled_at is not null));

alter table public.owner_subscriptions drop constraint if exists owner_subscriptions_window;
alter table public.owner_subscriptions add constraint owner_subscriptions_window
  check (ends_at is null or ends_at > starts_at);

alter table public.owner_subscriptions drop constraint if exists owner_subscriptions_grace;
alter table public.owner_subscriptions add constraint owner_subscriptions_grace
  check (grace_until is null or (ends_at is not null and grace_until >= ends_at));

alter table public.owner_subscriptions drop constraint if exists owner_subscriptions_price;
alter table public.owner_subscriptions add constraint owner_subscriptions_price
  check (
    (locked_monthly_price is null or locked_monthly_price >= 0)
    and (discount_pct is null or discount_pct between 0 and 100)
  );

alter table public.owner_subscriptions drop constraint if exists owner_subscriptions_text_len;
alter table public.owner_subscriptions add constraint owner_subscriptions_text_len
  check (
    (billing_ref is null or char_length(billing_ref) <= 120)
    and (admin_notes is null or char_length(admin_notes) <= 2000)
  );

create index if not exists owner_subscriptions_owner_idx
  on public.owner_subscriptions (owner_id, starts_at desc);

create index if not exists owner_subscriptions_active_window_idx
  on public.owner_subscriptions (ends_at, grace_until)
  where status = 'active';

drop trigger if exists owner_subscriptions_before_write on public.owner_subscriptions;
create trigger owner_subscriptions_before_write
  before insert or update on public.owner_subscriptions
  for each row execute procedure public.plan_tables_before_write();

-- --- owner_subscription_shops ---
create table if not exists public.owner_subscription_shops (
  subscription_id uuid not null references public.owner_subscriptions (id) on delete cascade,
  shop_id uuid not null references public.shops (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (subscription_id, shop_id)
);

comment on table public.owner_subscription_shops is
  'Cafes a subscription covers. Coverage applies only while the subscription owner is the cafe''s verified owner.';

create index if not exists owner_subscription_shops_shop_idx
  on public.owner_subscription_shops (shop_id);

-- --- plan_requests ---
create table if not exists public.plan_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  requested_tier text not null references public.plan_tiers (code) on update cascade on delete restrict,
  shop_id uuid references public.shops (id) on delete set null,
  message text,
  status text not null default 'open',
  admin_notes text,
  handled_by uuid references auth.users (id) on delete set null,
  handled_at timestamptz,
  subscription_id uuid references public.owner_subscriptions (id) on delete set null,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.plan_requests is
  'Owner upgrade requests (manual sales queue in beta). subscription_id links the subscription an admin created from it.';
comment on column public.plan_requests.status is
  'open | contacted | approved | declined | cancelled (by the owner).';

alter table public.plan_requests drop constraint if exists plan_requests_status;
alter table public.plan_requests add constraint plan_requests_status
  check (status in ('open', 'contacted', 'approved', 'declined', 'cancelled'));

alter table public.plan_requests drop constraint if exists plan_requests_text_len;
alter table public.plan_requests add constraint plan_requests_text_len
  check (
    (message is null or char_length(message) <= 500)
    and (admin_notes is null or char_length(admin_notes) <= 2000)
  );

-- One request in flight per owner.
create unique index if not exists plan_requests_one_open_uidx
  on public.plan_requests (owner_id)
  where status in ('open', 'contacted');

create index if not exists plan_requests_queue_idx
  on public.plan_requests (status, created_at desc);

create index if not exists plan_requests_owner_idx
  on public.plan_requests (owner_id, created_at desc);

drop trigger if exists plan_requests_before_write on public.plan_requests;
create trigger plan_requests_before_write
  before insert or update on public.plan_requests
  for each row execute procedure public.plan_tables_before_write();

-- --- pioneer_enrollments ---
-- One row per cafe, ever (shop_id unique). The 50-slot cap, the
-- big-chain exclusion and one-per-owner are settings, enforced by
-- admin_enroll_pioneer under a global advisory lock (T1.4), so they
-- can be changed without a migration.
create table if not exists public.pioneer_enrollments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  owner_id uuid references auth.users (id) on delete set null,
  status text not null default 'active',
  enrolled_at timestamptz not null default now(),
  free_until timestamptz not null,
  discount_pct numeric(5, 2),
  subscription_id uuid references public.owner_subscriptions (id) on delete set null,
  badge_award_id uuid references public.badge_awards (id) on delete set null,
  ended_at timestamptz,
  end_reason text,
  admin_notes text,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pioneer_enrollments_shop_key unique (shop_id)
);

comment on table public.pioneer_enrollments is
  'Pioneer Partner slots: one row per cafe, across the whole listing (no per-city table). Pro is free until free_until through subscription_id.';
comment on column public.pioneer_enrollments.status is
  'active | graduated (free period ended) | forfeited (owner gave it up or lost the cafe) | revoked (admin).';
comment on column public.pioneer_enrollments.discount_pct is
  'Optional discount offered after the free period.';
comment on column public.pioneer_enrollments.owner_id is
  'Owner account at enrollment. Null only if that account was deleted; the row is kept so slot history stays stable.';

alter table public.pioneer_enrollments drop constraint if exists pioneer_enrollments_status;
alter table public.pioneer_enrollments add constraint pioneer_enrollments_status
  check (status in ('active', 'graduated', 'forfeited', 'revoked'));

alter table public.pioneer_enrollments drop constraint if exists pioneer_enrollments_ended;
alter table public.pioneer_enrollments add constraint pioneer_enrollments_ended
  check ((status = 'active') = (ended_at is null));

alter table public.pioneer_enrollments drop constraint if exists pioneer_enrollments_window;
alter table public.pioneer_enrollments add constraint pioneer_enrollments_window
  check (free_until > enrolled_at);

alter table public.pioneer_enrollments drop constraint if exists pioneer_enrollments_discount;
alter table public.pioneer_enrollments add constraint pioneer_enrollments_discount
  check (discount_pct is null or discount_pct between 0 and 100);

alter table public.pioneer_enrollments drop constraint if exists pioneer_enrollments_text_len;
alter table public.pioneer_enrollments add constraint pioneer_enrollments_text_len
  check (
    (end_reason is null or char_length(end_reason) <= 280)
    and (admin_notes is null or char_length(admin_notes) <= 2000)
  );

create index if not exists pioneer_enrollments_owner_idx
  on public.pioneer_enrollments (owner_id);

create index if not exists pioneer_enrollments_status_idx
  on public.pioneer_enrollments (status, free_until);

create index if not exists pioneer_enrollments_subscription_idx
  on public.pioneer_enrollments (subscription_id);

drop trigger if exists pioneer_enrollments_before_write on public.pioneer_enrollments;
create trigger pioneer_enrollments_before_write
  before insert or update on public.pioneer_enrollments
  for each row execute procedure public.plan_tables_before_write();

-- --- Downgrade: cards to keep, and plan-inactive cards ---
-- Scoped to the subscription whose grace is running, so a choice
-- made in one downgrade never carries into a later one.
create table if not exists public.plan_downgrade_card_choices (
  subscription_id uuid not null references public.owner_subscriptions (id) on delete cascade,
  card_id uuid not null references public.loyalty_cards (id) on delete cascade,
  chosen_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (subscription_id, card_id)
);

comment on table public.plan_downgrade_card_choices is
  'Stamp cards the owner chose to keep active during a subscription''s grace. With no rows, the default (newest cards up to the limit) applies after grace_until.';

create index if not exists plan_downgrade_card_choices_card_idx
  on public.plan_downgrade_card_choices (card_id);

alter table public.loyalty_cards
  add column if not exists plan_inactive_at timestamptz;

comment on column public.loyalty_cards.plan_inactive_at is
  'Set when a downgrade switched this card off (over the plan limit). Card, enrollments and stamps are kept; clearing it restores the card. Null = not limited by plan. Separate from enabled/cancelled_at, which mean ended.';

create index if not exists loyalty_cards_plan_inactive_idx
  on public.loyalty_cards (plan_inactive_at)
  where plan_inactive_at is not null;

-- --- RLS ---
alter table public.plan_tiers enable row level security;
alter table public.plan_tiers force row level security;
alter table public.program_settings enable row level security;
alter table public.program_settings force row level security;
alter table public.owner_subscriptions enable row level security;
alter table public.owner_subscriptions force row level security;
alter table public.owner_subscription_shops enable row level security;
alter table public.owner_subscription_shops force row level security;
alter table public.plan_requests enable row level security;
alter table public.plan_requests force row level security;
alter table public.pioneer_enrollments enable row level security;
alter table public.pioneer_enrollments force row level security;
alter table public.plan_downgrade_card_choices enable row level security;
alter table public.plan_downgrade_card_choices force row level security;

-- Config: admins only. Owners get the catalog from get_plan_catalog (T1.2).
drop policy if exists plan_tiers_admin_read on public.plan_tiers;
create policy plan_tiers_admin_read
  on public.plan_tiers
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists program_settings_admin_read on public.program_settings;
create policy program_settings_admin_read
  on public.program_settings
  for select
  to authenticated
  using (public.is_admin());

-- Subscriptions: own account, admins.
drop policy if exists owner_subscriptions_owner_read on public.owner_subscriptions;
create policy owner_subscriptions_owner_read
  on public.owner_subscriptions
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists owner_subscriptions_admin_read on public.owner_subscriptions;
create policy owner_subscriptions_admin_read
  on public.owner_subscriptions
  for select
  to authenticated
  using (public.is_admin());

-- Subscription cafes: through the caller's own subscription. The
-- subquery runs under owner_subscriptions RLS, which already limits
-- it to the caller's rows; it never refers back here (no recursion).
drop policy if exists owner_subscription_shops_owner_read on public.owner_subscription_shops;
create policy owner_subscription_shops_owner_read
  on public.owner_subscription_shops
  for select
  to authenticated
  using (
    exists (
      select 1 from public.owner_subscriptions s
      where s.id = subscription_id
        and s.owner_id = (select auth.uid())
    )
  );

drop policy if exists owner_subscription_shops_admin_read on public.owner_subscription_shops;
create policy owner_subscription_shops_admin_read
  on public.owner_subscription_shops
  for select
  to authenticated
  using (public.is_admin());

-- Requests: own, admins.
drop policy if exists plan_requests_owner_read on public.plan_requests;
create policy plan_requests_owner_read
  on public.plan_requests
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists plan_requests_admin_read on public.plan_requests;
create policy plan_requests_admin_read
  on public.plan_requests
  for select
  to authenticated
  using (public.is_admin());

-- Pioneer: the enrolled owner account, admins. A new owner of the
-- cafe does not see the previous owner's enrollment.
drop policy if exists pioneer_enrollments_owner_read on public.pioneer_enrollments;
create policy pioneer_enrollments_owner_read
  on public.pioneer_enrollments
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists pioneer_enrollments_admin_read on public.pioneer_enrollments;
create policy pioneer_enrollments_admin_read
  on public.pioneer_enrollments
  for select
  to authenticated
  using (public.is_admin());

-- Card choices: through the caller's own subscription, admins.
drop policy if exists plan_downgrade_card_choices_owner_read on public.plan_downgrade_card_choices;
create policy plan_downgrade_card_choices_owner_read
  on public.plan_downgrade_card_choices
  for select
  to authenticated
  using (
    exists (
      select 1 from public.owner_subscriptions s
      where s.id = subscription_id
        and s.owner_id = (select auth.uid())
    )
  );

drop policy if exists plan_downgrade_card_choices_admin_read on public.plan_downgrade_card_choices;
create policy plan_downgrade_card_choices_admin_read
  on public.plan_downgrade_card_choices
  for select
  to authenticated
  using (public.is_admin());

-- --- Privileges ---
-- Supabase grants new tables to anon/authenticated by default.
-- Strip that, then grant reads only. No insert/update/delete for
-- any API role: writes go through security definer RPCs.
revoke all on public.plan_tiers from public, anon, authenticated;
revoke all on public.program_settings from public, anon, authenticated;
revoke all on public.owner_subscriptions from public, anon, authenticated;
revoke all on public.owner_subscription_shops from public, anon, authenticated;
revoke all on public.plan_requests from public, anon, authenticated;
revoke all on public.pioneer_enrollments from public, anon, authenticated;
revoke all on public.plan_downgrade_card_choices from public, anon, authenticated;

grant select on public.plan_tiers to authenticated;
grant select on public.program_settings to authenticated;
grant select on public.owner_subscription_shops to authenticated;
grant select on public.plan_downgrade_card_choices to authenticated;

-- Column lists: admin_notes and actor ids stay server-side.
grant select (
  id, owner_id, tier, source, status, starts_at, ends_at, grace_until,
  locked_monthly_price, discount_pct, billing_ref, cancelled_at, created_at, updated_at
) on public.owner_subscriptions to authenticated;

grant select (
  id, owner_id, requested_tier, shop_id, message, status, handled_at,
  subscription_id, created_at, updated_at
) on public.plan_requests to authenticated;

grant select (
  id, shop_id, owner_id, status, enrolled_at, free_until, discount_pct,
  subscription_id, badge_award_id, ended_at, end_reason, created_at, updated_at
) on public.pioneer_enrollments to authenticated;

-- loyalty_cards uses column grants (20261212_loyalty_cards.sql);
-- add the new column next to enabled / cancelled_at.
grant select (plan_inactive_at) on public.loyalty_cards to anon, authenticated;

revoke all on function public.plan_tables_before_write() from public, anon, authenticated;

-- --- Seeds ---
-- Idempotent. Re-running adds any missing keys but never overwrites
-- values an admin has edited (existing jsonb wins in the merge), and
-- never touches label, price or sort order of an existing tier.
insert into public.plan_tiers (code, label, monthly_price, features, limits, sort_order)
values
  (
    'starter', 'Starter', null,
    jsonb_build_object(
      'analytics_basic', true,
      'analytics_full', false,
      'analytics', false,
      'analytics_cross_branch', false,
      'card_branding', false,
      'multi_branch_card', false,
      'priority_search', false,
      'pro_pin', false,
      'theme', false,
      'ad_poster', false,
      'featured_photos', false,
      'qr_poster', false
    ),
    jsonb_build_object(
      'stamp_cards', 1,
      'cashier_seats', 0,
      'gallery_photos', 3,
      'monthly_redemptions', null
    ),
    10
  ),
  (
    'pro', 'Pro', null,
    jsonb_build_object(
      'analytics_basic', true,
      'analytics_full', true,
      'analytics', true,
      'analytics_cross_branch', false,
      'card_branding', true,
      'multi_branch_card', false,
      'priority_search', true,
      'pro_pin', true,
      'theme', true,
      'ad_poster', true,
      'featured_photos', true,
      'qr_poster', true
    ),
    jsonb_build_object(
      'stamp_cards', 5,
      'cashier_seats', 3,
      'gallery_photos', 8,
      'monthly_redemptions', null
    ),
    20
  ),
  (
    'chain', 'Chain', null,
    jsonb_build_object(
      'analytics_basic', true,
      'analytics_full', true,
      'analytics', true,
      'analytics_cross_branch', true,
      'card_branding', true,
      'multi_branch_card', true,
      'priority_search', true,
      'pro_pin', true,
      'theme', true,
      'ad_poster', true,
      'featured_photos', true,
      'qr_poster', true
    ),
    jsonb_build_object(
      'stamp_cards', null,
      'cashier_seats', null,
      'gallery_photos', 8,
      'monthly_redemptions', null
    ),
    30
  )
on conflict (code) do update
  set features = excluded.features || public.plan_tiers.features,
      limits = excluded.limits || public.plan_tiers.limits
  where (excluded.features || public.plan_tiers.features) is distinct from public.plan_tiers.features
     or (excluded.limits || public.plan_tiers.limits) is distinct from public.plan_tiers.limits;

insert into public.program_settings (key, value, description)
values
  (
    'pioneer',
    jsonb_build_object(
      'enabled', true,
      'tier', 'pro',
      'slots_total', 50,
      'free_days', 365,
      'exclude_big_chains', true,
      'one_per_owner', true
    ),
    'Pioneer Partner program: tier granted, slots across the whole listing, free period, eligibility.'
  ),
  (
    'limits',
    jsonb_build_object(
      'redemptions_mode', 'soft',
      'near_pct', 80,
      'grace_days', 7
    ),
    'Usage limits: soft redemption cap (never refuse an earned voucher), warning threshold, downgrade grace days.'
  ),
  (
    'chain',
    jsonb_build_object('min_cafes', 3),
    'An owner account with at least min_cafes verified cafes counts as Chain.'
  ),
  (
    'stamp_cards',
    jsonb_build_object('general_availability', true),
    'Stamp cards open to all owners (within plan limits).'
  )
on conflict (key) do update
  set value = excluded.value || public.program_settings.value
  where (excluded.value || public.program_settings.value) is distinct from public.program_settings.value;

notify pgrst, 'reload schema';
