-- =========================================================
-- KapéDoko — Plan downgrade: grace, card choice, default
-- retention job, restore on upgrade, inactive stamp cards,
-- owner upgrade requests
-- =========================================================
-- Ticket #81 (plan task T1.3, docs/plans/freemium-alignment.md,
-- sections 2 "Downgrade", 5.3 "Downgrade", 5.5 item 8, open item 11).
--
-- Run AFTER 20261217_plan_gates.sql. Also needs (latest definition
-- by filename wins):
--   loyalty_cards.plan_inactive_at, plan_downgrade_card_choices,
--   owner_subscriptions, owner_subscription_shops, plan_requests,
--   plan_tiers                         20261215_plan_subscriptions_pioneer.sql
--   plan_effective, plan_window_state, plan_setting_int,
--   plan_limit_value, shop_limit, shop_usage
--                                      20261216_plan_entitlements.sql
--   plan_gate_label, save_owner_loyalty_card gate lock key
--                                      20261217_plan_gates.sql
--   loyalty_card_state (4 args), loyalty_card_is_live,
--   loyalty_cards_public_read          20261212_loyalty_cards.sql
--   loyalty_card_json, loyalty_apply_delta, list_my_loyalty_cards,
--   join_loyalty_card, lookup_loyalty_qr, add_loyalty_stamps
--                                      20261213_loyalty_rpcs.sql
--   shop_staff, shop_staff_invites     20261212_shop_staff.sql
--   notify(), notify_staff()           20261212_loyalty_notifications.sql,
--                                      20261208_notifications.sql
--   admin_write_audit                  20260929_admin_portal.sql
-- 20261219_plan_admin_rpcs.sql (#82) runs after this file and may call
-- restore_plan_cards(shop_id) from its admin plan assignment RPCs.
-- Safe to re-run.
--
-- ---------------------------------------------------------
-- How a downgrade works
-- ---------------------------------------------------------
-- 1. Grace. A subscription past ends_at but before grace_until is
--    still in force (plan_effective state 'grace', in_grace true).
--    Nothing is switched off. The owner sees my_downgrade_status and
--    may pick the stamp cards to keep at each cafe with
--    choose_downgrade_cards. The job sends one 'plan.grace_started'
--    notification per subscription and cafe when the cafe is over
--    the plan it will fall to.
-- 2. Grace ends. A (subscription, cafe) pair is DUE once the
--    subscription no longer covers the cafe:
--       expired    coverage end = grace_until (or ends_at + grace_days)
--       cancelled  coverage end = the earlier of cancelled_at and that
--    the subscription was in force before that end, the subscription
--    owner is still the cafe's verified owner (a transfer hands the
--    cafe over as Starter with nothing switched off, same rule as
--    shop_staff), and the pair has no plan_downgrade_events row yet.
--    apply_plan_downgrades() (pg_cron, hourly) and the owner RPCs
--    (lazily) apply every due pair ONCE against the cafe's CURRENT
--    effective plan (so a renewal or a new plan in the meantime means
--    nothing is switched off):
--      stamp cards   chosen cards first, then the newest other active
--                    cards, up to the limit; the rest get
--                    plan_inactive_at = now(). Card, rewards,
--                    enrollments, stamps and vouchers are untouched.
--      cashier seats open invite links are closed first (newest first;
--                    a link for several cafes just drops this cafe),
--                    then the most recently added staff are set to
--                    status 'removed' (removed_by null = by plan). The
--                    user account and their customer data are not
--                    touched; they are regular users again.
--      gallery       photos after the first <limit> in display order
--                    move from shops.gallery_object_keys to
--                    plan_shop_downgrade_state.hidden_photo_keys. No
--                    storage object is deleted.
--    One 'plan.downgraded' notification per pair, only when something
--    changed. The pair's row in plan_downgrade_events makes every
--    later run skip it (idempotent), and stores what was done.
-- 3. After grace the owner may still re-pick with
--    choose_downgrade_cards: the choice is applied at once (chosen
--    paused cards come back, unchosen cards are paused, within the
--    limit). Nothing else re-applies on its own, so a card the owner
--    makes later on Starter is never switched off by the job.
-- 4. Restore. The same job (and restore_plan_cards for admin RPCs)
--    clears plan_inactive_at on paused cards, newest first, up to the
--    cafe's current limit, and moves hidden photos back, once the
--    cafe's limit is higher than the limit in force when they were
--    paused (plan_shop_downgrade_state baselines). Ending a card on
--    the same plan does not bring a paused card back. Removed staff
--    are not restored: the owner invites them again.
--
-- Cards shared across cafes (Chain multi_branch_card)
--   plan_inactive_at is on the card, so a card is paused or running
--   at all its cafes at once, and it uses one slot at each cafe it is
--   on. The job keeps a shared card only if every cafe being
--   downgraded in the same run still has room for it; it never
--   checks cafes that are not being downgraded. Choosing for a cafe
--   replaces the decision for every card on that cafe, including a
--   shared card chosen earlier for another cafe; the RPC refuses a
--   choice that would put another cafe of the same subscription over
--   its limit.
--
-- Inactive cards (open item 11: view-only)
--   loyalty_card_state gains a 5-argument overload that returns
--   'inactive' for a card that would be live or scheduled but has
--   plan_inactive_at set. The 4-argument version is unchanged.
--   Inactive cards: no new stamps (add_loyalty_stamps raises a clear
--   message; lookup_loyalty_qr returns reason 'card_not_live' with
--   card.state 'inactive'), no new customers (join_loyalty_card), no
--   next cycle, hidden from public cafe pages (public read policies),
--   shown to owners and in the customer's wallet with state
--   'inactive' (view-only: stamps, rewards and vouchers). Earned
--   vouchers stay redeemable: redeem_loyalty_voucher and voucher
--   lookups never look at the card state.
--
-- Functions (API grants in brackets)
--   my_downgrade_status()                       [authenticated]
--   choose_downgrade_cards(shop_id, card_ids)   [authenticated, owner]
--   request_plan_upgrade(tier, message, shop_id) [authenticated]
--   apply_plan_downgrades()                     [service_role; pg_cron]
--   restore_plan_cards(shop_id)                 [service_role; definer RPCs]
--   loyalty_card_state(5 args)                  [anon, authenticated; pure]
--   plan_* helpers below                        [server only]
-- Redefined (same signatures, grants kept): loyalty_card_json,
--   loyalty_card_is_live, loyalty_apply_delta, list_my_loyalty_cards,
--   join_loyalty_card, lookup_loyalty_qr, add_loyalty_stamps; policy
--   loyalty_cards_public_read.
--
-- Scheduling: pg_cron job 'apply-plan-downgrades' at minute 11 of
-- every hour, created below when pg_cron is available (same pattern as
-- 20261128_shop_traffic_retention.sql). Without pg_cron, run
--   select public.apply_plan_downgrades();
-- hourly from any scheduler with the service role. Owners also apply
-- their own due cafes whenever they call my_downgrade_status or
-- choose_downgrade_cards.
--
-- ---------------------------------------------------------
-- Rollback (one transaction). Paused cards stay paused unless you
-- clear them first:
--   update public.loyalty_cards set plan_inactive_at = null where plan_inactive_at is not null;
-- and hidden photos are only in plan_shop_downgrade_state.
--   begin;
--   select cron.unschedule('apply-plan-downgrades');  -- if pg_cron
--   drop function if exists public.request_plan_upgrade(text, text, uuid);
--   drop function if exists public.my_downgrade_status();
--   drop function if exists public.choose_downgrade_cards(uuid, uuid[]);
--   drop function if exists public.apply_plan_downgrades();
--   drop function if exists public.restore_plan_cards(uuid);
--   drop function if exists public.plan_downgrade_run(uuid[]);
--   drop function if exists public.plan_downgrade_grace_notices(uuid[]);
--   drop function if exists public.plan_downgrade_cafe_json(uuid, uuid);
--   drop function if exists public.plan_restore_shop(uuid, boolean);
--   drop function if exists public.plan_apply_gallery_limit(uuid);
--   drop function if exists public.plan_apply_seat_limit(uuid);
--   drop function if exists public.plan_card_keep_pass(uuid[], uuid[]);
--   drop function if exists public.plan_lock_shops(uuid[]);
--   drop function if exists public.plan_downgrade_due(uuid[]);
--   drop function if exists public.plan_last_ended_subscription(uuid);
--   drop function if exists public.plan_tier_at(uuid, timestamptz, uuid);
--   drop function if exists public.plan_subscription_coverage_end(text, timestamptz, timestamptz, timestamptz);
--   drop table if exists public.plan_shop_downgrade_state;
--   drop table if exists public.plan_downgrade_events;
--   -- then re-run from 20261212_loyalty_cards.sql: loyalty_card_is_live
--   -- and the loyalty_cards_public_read policy; from
--   -- 20261213_loyalty_rpcs.sql: loyalty_card_json, loyalty_apply_delta,
--   -- list_my_loyalty_cards, join_loyalty_card, lookup_loyalty_qr,
--   -- add_loyalty_stamps; then
--   drop function if exists public.loyalty_card_state(boolean, timestamptz, timestamptz, timestamptz, timestamptz);
--   notify pgrst, 'reload schema';
--   commit;
-- =========================================================

-- =========================================================
-- Tables
-- =========================================================

-- One row per (subscription, cafe) downgrade that was applied. Its
-- existence is what makes the job idempotent.
create table if not exists public.plan_downgrade_events (
  subscription_id uuid not null references public.owner_subscriptions (id) on delete cascade,
  shop_id uuid not null references public.shops (id) on delete cascade,
  owner_id uuid references auth.users (id) on delete set null,
  coverage_ended_at timestamptz not null,
  applied_at timestamptz not null default now(),
  reapplied_at timestamptz,
  tier_after text not null,
  stamp_card_limit integer,
  cashier_seat_limit integer,
  gallery_photo_limit integer,
  choice text not null default 'default',
  cards_kept uuid[] not null default '{}',
  cards_paused uuid[] not null default '{}',
  staff_removed integer not null default 0,
  invites_closed integer not null default 0,
  photos_hidden integer not null default 0,
  primary key (subscription_id, shop_id)
);

comment on table public.plan_downgrade_events is
  'Downgrades applied by apply_plan_downgrades: one row per (subscription, cafe) once its grace ended. Limits are the cafe''s limits when applied (null = unlimited). choice: owner | default.';

alter table public.plan_downgrade_events drop constraint if exists plan_downgrade_events_choice;
alter table public.plan_downgrade_events add constraint plan_downgrade_events_choice
  check (choice in ('owner', 'default'));

create index if not exists plan_downgrade_events_shop_idx
  on public.plan_downgrade_events (shop_id, applied_at desc);

create index if not exists plan_downgrade_events_owner_idx
  on public.plan_downgrade_events (owner_id, applied_at desc);

-- Per cafe: photos hidden by a downgrade, and the limits in force when
-- cards were last paused or restored (restore only when the current
-- limit is higher). Null limit = unlimited.
create table if not exists public.plan_shop_downgrade_state (
  shop_id uuid primary key references public.shops (id) on delete cascade,
  stamp_card_limit integer,
  gallery_photo_limit integer,
  hidden_photo_keys text[] not null default '{}'::text[],
  updated_at timestamptz not null default now()
);

comment on table public.plan_shop_downgrade_state is
  'Per cafe downgrade state: gallery photos hidden by plan (kept, not deleted; shown again on upgrade) and the stamp card / gallery limits in force when the cafe was last limited or restored.';

alter table public.plan_shop_downgrade_state drop constraint if exists plan_shop_downgrade_state_hidden_len;
alter table public.plan_shop_downgrade_state add constraint plan_shop_downgrade_state_hidden_len
  check (cardinality(hidden_photo_keys) <= 50);

alter table public.plan_downgrade_events enable row level security;
alter table public.plan_downgrade_events force row level security;
alter table public.plan_shop_downgrade_state enable row level security;
alter table public.plan_shop_downgrade_state force row level security;

drop policy if exists plan_downgrade_events_owner_read on public.plan_downgrade_events;
create policy plan_downgrade_events_owner_read
  on public.plan_downgrade_events
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists plan_downgrade_events_admin_read on public.plan_downgrade_events;
create policy plan_downgrade_events_admin_read
  on public.plan_downgrade_events
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists plan_shop_downgrade_state_owner_read on public.plan_shop_downgrade_state;
create policy plan_shop_downgrade_state_owner_read
  on public.plan_shop_downgrade_state
  for select
  to authenticated
  using (public.is_shop_owner(shop_id));

drop policy if exists plan_shop_downgrade_state_admin_read on public.plan_shop_downgrade_state;
create policy plan_shop_downgrade_state_admin_read
  on public.plan_shop_downgrade_state
  for select
  to authenticated
  using (public.is_admin());

revoke all on public.plan_downgrade_events from public, anon, authenticated;
revoke all on public.plan_shop_downgrade_state from public, anon, authenticated;
grant select on public.plan_downgrade_events to authenticated;
grant select on public.plan_shop_downgrade_state to authenticated;

-- =========================================================
-- Inactive card state
-- =========================================================

-- 5-argument overload. 'inactive' only replaces 'live' or 'scheduled';
-- an ended card stays 'ended'. The 4-argument version is unchanged.
create or replace function public.loyalty_card_state(
  p_enabled boolean,
  p_cancelled_at timestamptz,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_plan_inactive_at timestamptz
)
returns text
language sql
stable
as $$
  select case
    when p_cancelled_at is not null or not coalesce(p_enabled, false) then 'ended'
    when p_ends_at <= now() then 'ended'
    when p_plan_inactive_at is not null then 'inactive'
    when p_starts_at <= now() then 'live'
    else 'scheduled'
  end;
$$;

comment on function public.loyalty_card_state(boolean, timestamptz, timestamptz, timestamptz, timestamptz) is
  'live | scheduled | inactive | ended. inactive = would be live or scheduled but paused by a plan downgrade (plan_inactive_at): view-only, no new stamps or customers, earned vouchers still redeem.';

grant execute on function public.loyalty_card_state(boolean, timestamptz, timestamptz, timestamptz, timestamptz) to anon, authenticated;

-- Card JSON for owner lists and the wallet: state now includes
-- 'inactive' (plan_inactive_at is already in to_jsonb(card)).
create or replace function public.loyalty_card_json(p_card public.loyalty_cards)
returns jsonb
language sql
stable
set search_path = public
as $$
  select (to_jsonb(p_card) - 'created_by' - 'updated_by')
    || jsonb_build_object(
      'state',
      public.loyalty_card_state(p_card.enabled, p_card.cancelled_at, p_card.starts_at, p_card.ends_at, p_card.plan_inactive_at)
    );
$$;

-- Public policy helper (loyalty_card_shops / loyalty_rewards public
-- reads): an inactive card is not public.
create or replace function public.loyalty_card_is_live(p_card_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.loyalty_cards c
    where c.id = p_card_id
      and c.enabled
      and c.cancelled_at is null
      and c.plan_inactive_at is null
      and c.starts_at <= now()
      and c.ends_at > now()
  );
$$;

drop policy if exists loyalty_cards_public_read on public.loyalty_cards;
create policy loyalty_cards_public_read
  on public.loyalty_cards
  for select
  to anon, authenticated
  using (
    enabled
    and cancelled_at is null
    and plan_inactive_at is null
    and starts_at <= now()
    and ends_at > now()
  );

-- Copied from 20261213_loyalty_rpcs.sql; only the next-cycle check
-- uses the 5-argument state (no new cycle on an inactive card).
create or replace function public.loyalty_apply_delta(
  p_enrollment_id uuid,
  p_delta integer,
  p_kind text,
  p_shop_id uuid,
  p_idempotency_key uuid,
  p_note text,
  p_undo_of uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  enr public.loyalty_enrollments;
  card public.loyalty_cards;
  prev_stamps integer;
  next_stamps integer;
  event_id uuid;
begin
  select * into enr from public.loyalty_enrollments where id = p_enrollment_id for update;
  select * into card from public.loyalty_cards where id = enr.card_id;

  prev_stamps := enr.stamps;
  next_stamps := enr.stamps + p_delta;
  if next_stamps < 0 or next_stamps > card.total_stamps then
    raise exception 'Stamps must stay between 0 and %.', card.total_stamps;
  end if;

  insert into public.loyalty_stamp_events (
    enrollment_id, shop_id, staff_id, delta, kind, stamps_after, idempotency_key, undo_of, note
  )
  values (
    enr.id, p_shop_id, auth.uid(), p_delta, p_kind, next_stamps, p_idempotency_key, p_undo_of,
    nullif(btrim(coalesce(p_note, '')), '')
  )
  returning id into event_id;

  update public.loyalty_enrollments
  set stamps = next_stamps,
      last_stamped_at = case when p_kind = 'stamp' then now() else last_stamped_at end
  where id = enr.id;

  if p_delta > 0 then
    insert into public.loyalty_vouchers (
      enrollment_id, reward_id, issued_event_id, at_stamp, title_snapshot, details_snapshot,
      token, short_code, expires_at
    )
    select
      enr.id, r.id, event_id, r.at_stamp, r.title, r.details,
      -- token / short_code are replaced by loyalty_vouchers_before_write
      'pending-token-pending-token', 'KD-22222222',
      greatest(card.ends_at, now()) + make_interval(days => card.voucher_grace_days)
    from public.loyalty_rewards r
    where r.card_id = card.id
      and r.at_stamp > prev_stamps
      and r.at_stamp <= next_stamps
    order by r.at_stamp
    on conflict (enrollment_id, at_stamp) where status <> 'void' do nothing;

    if next_stamps >= card.total_stamps and enr.status = 'active' then
      update public.loyalty_enrollments
      set status = 'completed',
          completed_at = now()
      where id = enr.id;

      if card.repeatable
         and public.loyalty_card_state(card.enabled, card.cancelled_at, card.starts_at, card.ends_at, card.plan_inactive_at) = 'live' then
        insert into public.loyalty_enrollments (card_id, customer_id, cycle, qr_token, short_code)
        values (card.id, enr.customer_id, enr.cycle + 1, 'pending-token-pending-token', 'KD-22222222')
        on conflict do nothing;
      end if;
    end if;
  end if;

  return event_id;
end;
$$;

-- Copied from 20261213_loyalty_rpcs.sql; sort order puts inactive
-- cards after live and scheduled ones (existing order unchanged).
create or replace function public.list_my_loyalty_cards()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  result jsonb;
begin
  if uid is null then
    raise exception 'Sign in to see your stamp cards.';
  end if;

  select coalesce(jsonb_agg(item order by sort_state, sort_created desc), '[]'::jsonb)
    into result
  from (
    select
      case public.loyalty_card_state(c.enabled, c.cancelled_at, c.starts_at, c.ends_at, c.plan_inactive_at)
        when 'live' then 0 when 'scheduled' then 1 when 'inactive' then 2 else 3 end as sort_state,
      c.created_at as sort_created,
      public.loyalty_card_json(c)
      || jsonb_build_object(
        'can_edit', public.loyalty_owner_can_edit(c.id),
        'locked', public.loyalty_card_has_enrollments(c.id),
        'rewards', public.loyalty_rewards_json(c.id),
        'shops', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'id', s.id,
              'name', s.name,
              'owned', public.is_shop_owner(s.id),
              'stamps', coalesce((
                select sum(ev.delta)
                from public.loyalty_stamp_events ev
                join public.loyalty_enrollments e2 on e2.id = ev.enrollment_id
                where e2.card_id = c.id
                  and ev.shop_id = s.id
                  and ev.kind in ('stamp', 'undo')
              ), 0),
              'redeemed', (
                select count(*)
                from public.loyalty_vouchers v
                join public.loyalty_enrollments e3 on e3.id = v.enrollment_id
                where e3.card_id = c.id
                  and v.redeemed_shop_id = s.id
                  and v.status = 'redeemed'
              )
            )
            order by s.name
          )
          from public.loyalty_card_shops cs
          join public.shops s on s.id = cs.shop_id
          where cs.card_id = c.id
        ), '[]'::jsonb),
        'stats', (
          select jsonb_build_object(
            'holders', count(distinct e.customer_id),
            'active_holders', count(distinct e.customer_id) filter (where e.status = 'active'),
            'completed', count(*) filter (where e.status = 'completed'),
            'stamps_given', coalesce((
              select sum(ev.delta)
              from public.loyalty_stamp_events ev
              join public.loyalty_enrollments e4 on e4.id = ev.enrollment_id
              where e4.card_id = c.id
                and ev.kind in ('stamp', 'undo')
            ), 0),
            'vouchers_issued', (
              select count(*)
              from public.loyalty_vouchers v
              join public.loyalty_enrollments e5 on e5.id = v.enrollment_id
              where e5.card_id = c.id
                and v.status <> 'void'
            ),
            'vouchers_redeemed', (
              select count(*)
              from public.loyalty_vouchers v
              join public.loyalty_enrollments e6 on e6.id = v.enrollment_id
              where e6.card_id = c.id
                and v.status = 'redeemed'
            )
          )
          from public.loyalty_enrollments e
          where e.card_id = c.id
        )
      ) as item
    from public.loyalty_cards c
    where public.loyalty_card_is_mine(c.id)
  ) cards;

  return result;
end;
$$;

-- Copied from 20261213_loyalty_rpcs.sql; an inactive card cannot be
-- joined (same message as any card that is not live).
create or replace function public.join_loyalty_card(p_card_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  card public.loyalty_cards;
  enr public.loyalty_enrollments;
  already boolean := false;
  next_cycle integer;
begin
  if uid is null then
    raise exception 'Sign in to add a stamp card.';
  end if;
  perform set_config('app.loyalty_rpc', 'on', true);

  select * into card from public.loyalty_cards where id = p_card_id;
  if card.id is null
     or public.loyalty_card_state(card.enabled, card.cancelled_at, card.starts_at, card.ends_at, card.plan_inactive_at) <> 'live'
     or not exists (
       select 1
       from public.loyalty_card_shops cs
       join public.shops s on s.id = cs.shop_id
       where cs.card_id = card.id
         and s.status = 'approved'
     ) then
    raise exception 'This stamp card is not available right now.';
  end if;

  select * into enr
  from public.loyalty_enrollments
  where card_id = card.id
    and customer_id = uid
    and status = 'active';

  if enr.id is not null then
    already := true;
    if enr.archived_at is not null then
      update public.loyalty_enrollments set archived_at = null where id = enr.id returning * into enr;
    end if;
  else
    if not card.repeatable and exists (
      select 1 from public.loyalty_enrollments
      where card_id = card.id
        and customer_id = uid
        and status = 'completed'
    ) then
      raise exception 'You already finished this stamp card.';
    end if;
    if (
      select count(*) from public.loyalty_enrollments
      where customer_id = uid
        and status = 'active'
    ) >= 100 then
      raise exception 'Your wallet is full. Remove a card you no longer use first.';
    end if;

    select coalesce(max(cycle), 0) + 1
      into next_cycle
    from public.loyalty_enrollments
    where card_id = card.id
      and customer_id = uid;

    -- qr_token / short_code are replaced by the before-insert trigger.
    insert into public.loyalty_enrollments (card_id, customer_id, cycle, qr_token, short_code)
    values (card.id, uid, next_cycle, 'pending-token-pending-token', 'KD-22222222')
    on conflict do nothing
    returning * into enr;

    if enr.id is null then
      -- Lost a race with another tap; return the winner.
      already := true;
      select * into enr
      from public.loyalty_enrollments
      where card_id = card.id
        and customer_id = uid
        and status = 'active';
      if enr.id is null then
        raise exception 'Could not add this card. Try again.';
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'enrollment_id', enr.id,
    'card_id', card.id,
    'cycle', enr.cycle,
    'stamps', enr.stamps,
    'total_stamps', card.total_stamps,
    'already_joined', already
  );
end;
$$;

-- Copied from 20261213_loyalty_rpcs.sql; card.state may now be
-- 'inactive', which gives reason 'card_not_live' (no new reason code).
-- Voucher lookups are unchanged and ignore the card state.
create or replace function public.lookup_loyalty_qr(p_payload text, p_shop_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  guessable boolean := public.loyalty_payload_is_guessable(p_payload);
  resolved record;
  enr public.loyalty_enrollments;
  card public.loyalty_cards;
  v public.loyalty_vouchers;
  card_state text;
  on_card boolean := false;
  remaining integer;
  visit_left integer;
  redeemed_shop text;
  reason text;
begin
  if uid is null then
    raise exception 'Sign in to use the counter.';
  end if;
  if p_shop_id is null or not public.is_shop_staff(p_shop_id) then
    raise exception 'You are not on the counter for this cafe.';
  end if;

  -- Over the limit: typed codes and bare tokens wait a minute;
  -- scanned kd:card: / kd:voucher: QRs (128-bit tokens) still work.
  perform public.loyalty_throttle_hit(guessable, false);

  select * into resolved from public.loyalty_resolve_payload(p_payload);

  if resolved.kind = 'card' then
    select * into enr
    from public.loyalty_enrollments
    where id = public.loyalty_current_enrollment_id(resolved.enrollment_id);
    select * into card from public.loyalty_cards where id = enr.card_id;
    on_card := exists (
      select 1 from public.loyalty_card_shops cs
      where cs.card_id = card.id and cs.shop_id = p_shop_id
    );
  elsif resolved.kind = 'voucher' then
    select * into v from public.loyalty_vouchers where id = resolved.voucher_id;
    select * into enr from public.loyalty_enrollments where id = v.enrollment_id;
    select * into card from public.loyalty_cards where id = enr.card_id;
    on_card := exists (
      select 1 from public.loyalty_card_shops cs
      where cs.card_id = card.id and cs.shop_id = p_shop_id
    );
  end if;

  -- Nothing found, or another cafe's card or voucher: one answer,
  -- so codes can't be probed across cafes.
  if not on_card then
    perform public.loyalty_throttle_hit(false, true);
    return jsonb_build_object('kind', 'unknown', 'ok', false, 'reason', 'not_found');
  end if;

  if guessable then
    perform public.loyalty_throttle_hit(false, true);
  end if;

  if resolved.kind = 'card' then
    card_state := public.loyalty_card_state(card.enabled, card.cancelled_at, card.starts_at, card.ends_at, card.plan_inactive_at);
    remaining := greatest(card.total_stamps - enr.stamps, 0);
    visit_left := greatest(
      card.max_stamps_per_visit - public.loyalty_visit_stamps(card.id, enr.customer_id),
      0
    );
    reason := case
      when enr.customer_id = uid then 'own_card'
      when card_state <> 'live' then 'card_not_live'
      when enr.status <> 'active' then 'completed'
      when remaining = 0 then 'completed'
      when visit_left = 0 then 'visit_limit'
      else null
    end;

    return jsonb_build_object(
      'kind', 'card',
      'ok', reason is null,
      'reason', reason,
      'enrollment_id', enr.id,
      'customer_name', public.loyalty_customer_label(enr.customer_id),
      'card', jsonb_build_object(
        'id', card.id,
        'name', card.name,
        'event_label', card.event_label,
        'total_stamps', card.total_stamps,
        'max_stamps_per_visit', card.max_stamps_per_visit,
        'text_hex', card.text_hex,
        'accent_hex', card.accent_hex,
        'background_key', card.background_key,
        'scrim', card.scrim,
        'state', card_state
      ),
      'cycle', enr.cycle,
      'stamps', enr.stamps,
      'remaining', remaining,
      -- What this visit can still take: per-visit allowance left in
      -- the 30-minute window, capped by the room on the card.
      'max_now', least(visit_left, remaining),
      'next_reward', public.loyalty_next_reward_json(card.id, enr.stamps),
      'last_stamped_at', case
        when enr.last_stamped_at > now() - interval '10 minutes' then enr.last_stamped_at
      end
    );
  end if;

  select s.name into redeemed_shop from public.shops s where s.id = v.redeemed_shop_id;
  reason := case
    when v.status = 'redeemed' then 'redeemed'
    when v.status = 'void' then 'void'
    when v.expires_at <= now() then 'expired'
    when enr.customer_id = uid then 'own_voucher'
    else null
  end;

  return jsonb_build_object(
    'kind', 'voucher',
    'ok', reason is null,
    'reason', reason,
    'voucher_id', v.id,
    'customer_name', public.loyalty_customer_label(enr.customer_id),
    'card_name', card.name,
    'at_stamp', v.at_stamp,
    'title', v.title_snapshot,
    'details', v.details_snapshot,
    'status', v.status,
    'expires_at', v.expires_at,
    'redeemed_at', v.redeemed_at,
    'redeemed_shop_name', redeemed_shop
  );
end;
$$;

comment on function public.lookup_loyalty_qr(text, uuid) is
  'Counter. Card or voucher on the caller''s cafe, or {kind: unknown, reason: not_found} for anything else (including other cafes'' codes). max_now = per-visit allowance left in the 30-minute window, capped by the room on the card. A card paused by a plan downgrade has card.state ''inactive'' and reason card_not_live; its vouchers still redeem. Throttled per user.';

-- Copied from 20261213_loyalty_rpcs.sql; an inactive card refuses
-- new stamps with its own message.
create or replace function public.add_loyalty_stamps(
  p_token text,
  p_shop_id uuid,
  p_count integer,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  prior public.loyalty_stamp_events;
  resolved record;
  enr_id uuid;
  enr public.loyalty_enrollments;
  card public.loyalty_cards;
  visit_given integer;
  allowed integer;
  event_id uuid;
  result jsonb;
  card_state text;
begin
  if uid is null then
    raise exception 'Sign in to use the counter.';
  end if;
  if p_idempotency_key is null then
    raise exception 'Missing idempotency key';
  end if;
  if p_shop_id is null or not public.is_shop_staff(p_shop_id) then
    raise exception 'You are not on the counter for this cafe.';
  end if;
  if not exists (select 1 from public.shops s where s.id = p_shop_id and s.status = 'approved') then
    raise exception 'This cafe is not listed right now.';
  end if;
  perform set_config('app.loyalty_rpc', 'on', true);

  -- Replay (double tap, retry after a dropped connection). Before the
  -- throttle and visit checks, so a retry always gets its answer.
  select * into prior from public.loyalty_stamp_events where idempotency_key = p_idempotency_key;
  if prior.id is not null then
    if prior.staff_id is distinct from uid then
      raise exception 'This request was already used.';
    end if;
    return public.loyalty_stamp_result(prior.id) || jsonb_build_object('replayed', true);
  end if;

  perform public.loyalty_throttle_hit(public.loyalty_payload_is_guessable(p_token), false);

  select * into resolved from public.loyalty_resolve_payload(p_token);
  if resolved.kind = 'card' then
    enr_id := public.loyalty_current_enrollment_id(resolved.enrollment_id);
  end if;

  -- Unknown code, a voucher, or another cafe's card: the same refusal
  -- (returned, not raised, so the throttle hit is kept).
  if enr_id is null or not exists (
    select 1
    from public.loyalty_enrollments e
    join public.loyalty_card_shops cs on cs.card_id = e.card_id
    where e.id = enr_id
      and cs.shop_id = p_shop_id
  ) then
    perform public.loyalty_throttle_hit(false, true);
    return jsonb_build_object('kind', 'unknown', 'ok', false, 'reason', 'not_found');
  end if;

  perform public.loyalty_lock_enrollment(enr_id);

  -- Re-check under the lock: a concurrent request with the same key
  -- may have just finished.
  select * into prior from public.loyalty_stamp_events where idempotency_key = p_idempotency_key;
  if prior.id is not null then
    if prior.staff_id is distinct from uid then
      raise exception 'This request was already used.';
    end if;
    return public.loyalty_stamp_result(prior.id) || jsonb_build_object('replayed', true);
  end if;

  select * into enr from public.loyalty_enrollments where id = enr_id for update;
  if enr.id is null then
    raise exception 'This card just changed. Scan it again.';
  end if;
  select * into card from public.loyalty_cards where id = enr.card_id;
  if not exists (
    select 1 from public.loyalty_card_shops cs
    where cs.card_id = card.id and cs.shop_id = p_shop_id
  ) then
    raise exception 'This card just changed. Scan it again.';
  end if;
  if enr.status <> 'active' then
    raise exception 'This card is already finished. Ask the customer to open their current card.';
  end if;
  card_state := public.loyalty_card_state(card.enabled, card.cancelled_at, card.starts_at, card.ends_at, card.plan_inactive_at);
  if card_state = 'inactive' then
    raise exception 'This stamp card is paused because the cafe''s plan changed. The customer keeps their stamps and can still use rewards they already earned.';
  end if;
  if card_state <> 'live' then
    raise exception 'This stamp card is not running right now.';
  end if;
  if enr.customer_id = uid then
    raise exception 'You can''t stamp your own card.';
  end if;

  -- One visit = 30 minutes, across cycles, undone stamps excluded.
  visit_given := public.loyalty_visit_stamps(card.id, enr.customer_id);
  if visit_given > 0 and visit_given + greatest(coalesce(p_count, 1), 1) > card.max_stamps_per_visit then
    if visit_given >= card.max_stamps_per_visit then
      raise exception 'This customer already got % % this visit.',
        visit_given, case when visit_given = 1 then 'stamp' else 'stamps' end;
    end if;
    raise exception 'This customer already got % % this visit. Add up to % more.',
      visit_given, case when visit_given = 1 then 'stamp' else 'stamps' end,
      card.max_stamps_per_visit - visit_given;
  end if;

  allowed := least(card.max_stamps_per_visit - visit_given, card.total_stamps - enr.stamps);
  if allowed < 1 then
    raise exception 'This card is already full.';
  end if;
  if p_count is null or p_count < 1 or p_count > allowed then
    raise exception 'Add 1 to % stamps on this visit.', allowed;
  end if;

  event_id := public.loyalty_apply_delta(enr.id, p_count, 'stamp', p_shop_id, p_idempotency_key, null);

  if public.loyalty_payload_is_guessable(p_token) then
    perform public.loyalty_throttle_hit(false, true);
  end if;

  perform public.loyalty_notify_stamp_event(event_id);

  result := public.loyalty_stamp_result(event_id) || jsonb_build_object('replayed', false);
  return result;
end;
$$;

comment on function public.add_loyalty_stamps(text, uuid, integer, uuid) is
  'Counter. p_token: kd:card:<token>, bare token, or short code. 1..min(max_per_visit left in the 30-minute window, remaining) stamps. Idempotent on p_idempotency_key. Returns {ok:false, reason:not_found} for unknown codes and other cafes'' cards. Issues vouchers for rewards crossed; opens the next cycle when full. Refuses cards paused by a plan downgrade. Throttled per user.';

-- =========================================================
-- Internal helpers (server only)
-- =========================================================

-- When a subscription stopped covering its cafes, or null while it
-- still can (open-ended, active, grace, or scheduled). least() skips
-- nulls, so a cancelled open-ended subscription ends at cancelled_at.
create or replace function public.plan_subscription_coverage_end(
  p_status text,
  p_ends_at timestamptz,
  p_grace_until timestamptz,
  p_cancelled_at timestamptz
)
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_status = 'cancelled' then least(
      p_cancelled_at,
      case
        when p_ends_at is null then null
        else coalesce(p_grace_until, p_ends_at + make_interval(days => public.plan_setting_int('limits', 'grace_days', 7)))
      end
    )
    when p_ends_at is null then null
    else coalesce(p_grace_until, p_ends_at + make_interval(days => public.plan_setting_int('limits', 'grace_days', 7)))
  end;
$$;

comment on function public.plan_subscription_coverage_end(text, timestamptz, timestamptz, timestamptz) is
  'Internal. End of a subscription''s coverage including grace (cancelled: the earlier of cancelled_at and the grace end). Null = no end yet.';

-- Tier in force for a cafe at a given time, ignoring one subscription
-- (the one whose grace is running). Grace counts as in force.
create or replace function public.plan_tier_at(
  p_shop_id uuid,
  p_at timestamptz,
  p_exclude_subscription uuid default null
)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select s.tier
    from public.owner_subscription_shops ss
    join public.owner_subscriptions s on s.id = ss.subscription_id
    join public.shop_claims c
      on c.shop_id = ss.shop_id
     and c.claimant_id = s.owner_id
     and c.status = 'verified'
    left join public.plan_tiers t on t.code = s.tier
    where ss.shop_id = p_shop_id
      and s.status = 'active'
      and s.id is distinct from p_exclude_subscription
      and s.starts_at <= p_at
      and (
        s.ends_at is null
        or coalesce(s.grace_until, s.ends_at + make_interval(days => public.plan_setting_int('limits', 'grace_days', 7))) > p_at
      )
    order by coalesce(t.sort_order, 0) desc, s.id
    limit 1
  ), 'starter');
$$;

comment on function public.plan_tier_at(uuid, timestamptz, uuid) is
  'Internal. Tier covering a cafe at p_at (grace included), skipping p_exclude_subscription. starter when none.';

-- Most recent subscription of the cafe's current verified owner that
-- covered the cafe and has ended (coverage end in the past).
create or replace function public.plan_last_ended_subscription(
  p_shop_id uuid,
  out subscription_id uuid,
  out coverage_ended_at timestamptz,
  out tier text
)
language sql
stable
security definer
set search_path = public
as $$
  select s.id, ce.coverage_end, s.tier
  from public.owner_subscription_shops ss
  join public.owner_subscriptions s on s.id = ss.subscription_id
  join public.shop_claims c
    on c.shop_id = ss.shop_id
   and c.claimant_id = s.owner_id
   and c.status = 'verified'
  cross join lateral (
    select public.plan_subscription_coverage_end(s.status, s.ends_at, s.grace_until, s.cancelled_at) as coverage_end
  ) ce
  where ss.shop_id = p_shop_id
    and ce.coverage_end is not null
    and ce.coverage_end <= now()
    and s.starts_at < ce.coverage_end
  order by ce.coverage_end desc, s.id
  limit 1;
$$;

comment on function public.plan_last_ended_subscription(uuid) is
  'Internal. Latest ended subscription (owner still the verified owner) that covered the cafe.';

-- (subscription, cafe) pairs whose coverage ended and that were never
-- applied. p_shop_ids null = every cafe.
create or replace function public.plan_downgrade_due(p_shop_ids uuid[] default null)
returns table (
  subscription_id uuid,
  shop_id uuid,
  owner_id uuid,
  coverage_ended_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select s.id, ss.shop_id, s.owner_id, ce.coverage_end
  from public.owner_subscriptions s
  join public.owner_subscription_shops ss on ss.subscription_id = s.id
  join public.shop_claims c
    on c.shop_id = ss.shop_id
   and c.claimant_id = s.owner_id
   and c.status = 'verified'
  cross join lateral (
    select public.plan_subscription_coverage_end(s.status, s.ends_at, s.grace_until, s.cancelled_at) as coverage_end
  ) ce
  where ce.coverage_end is not null
    and ce.coverage_end <= now()
    and s.starts_at < ce.coverage_end
    and (p_shop_ids is null or ss.shop_id = any (p_shop_ids))
    and not exists (
      select 1 from public.plan_downgrade_events e
      where e.subscription_id = s.id
        and e.shop_id = ss.shop_id
    );
$$;

comment on function public.plan_downgrade_due(uuid[]) is
  'Internal. (subscription, cafe) pairs whose grace ended (or that were cancelled) and that have no plan_downgrade_events row yet.';

-- Same per-cafe lock as save_owner_loyalty_card (20261217), taken in
-- a fixed order, so card saves and downgrades take turns.
create or replace function public.plan_lock_shops(p_shop_ids uuid[])
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  sid uuid;
begin
  for sid in
    select distinct x from unnest(coalesce(p_shop_ids, '{}'::uuid[])) as x where x is not null order by x
  loop
    perform pg_advisory_xact_lock(hashtextextended('plan_gate:stamp_cards:' || sid::text, 0));
  end loop;
end;
$$;

-- Card keep pass over a set of cafes (p_shop_ids[i] downgraded under
-- p_sub_ids[i]; a cafe may repeat). Candidates: every not-ended card on
-- those cafes that is running, plus paused cards the owner chose.
-- Order: chosen first, then newest. A card is kept when every cafe of
-- the set it is on still has room (null limit = unlimited); cafes
-- outside the set are not checked. Kept paused cards are reactivated,
-- running cards without room are paused. Unchosen paused cards are
-- never reactivated here.
create or replace function public.plan_card_keep_pass(p_shop_ids uuid[], p_sub_ids uuid[])
returns table (
  card_id uuid,
  card_shop_ids uuid[],
  action text
)
language plpgsql
volatile
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  room jsonb := '{}'::jsonb;
  sid uuid;
  lim integer;
  r record;
  fits boolean;
  stamp_at timestamptz := now();
begin
  perform set_config('app.loyalty_rpc', 'on', true);

  foreach sid in array coalesce(p_shop_ids, '{}'::uuid[])
  loop
    lim := public.shop_limit(sid, 'stamp_cards');
    if lim is not null then
      room := room || jsonb_build_object(sid::text, lim);
    end if;
  end loop;

  for r in
    select
      c.id,
      c.plan_inactive_at,
      exists (
        select 1
        from public.plan_downgrade_card_choices ch
        join unnest(p_shop_ids, p_sub_ids) as x (x_shop, x_sub) on x.x_sub = ch.subscription_id
        join public.loyalty_card_shops cs2 on cs2.card_id = ch.card_id and cs2.shop_id = x.x_shop
        where ch.card_id = c.id
      ) as chosen,
      array(
        select distinct cs.shop_id
        from public.loyalty_card_shops cs
        where cs.card_id = c.id
          and cs.shop_id = any (p_shop_ids)
        order by cs.shop_id
      ) as scope,
      c.created_at
    from public.loyalty_cards c
    where c.enabled
      and c.cancelled_at is null
      and c.ends_at > now()
      and exists (
        select 1 from public.loyalty_card_shops cs
        where cs.card_id = c.id
          and cs.shop_id = any (p_shop_ids)
      )
    order by 3 desc, c.created_at desc, c.id
  loop
    if r.plan_inactive_at is not null and not r.chosen then
      continue;
    end if;

    select coalesce(bool_and(not (room ? s::text) or (room ->> s::text)::integer > 0), true)
      into fits
    from unnest(r.scope) as s;

    if fits then
      select room || coalesce(jsonb_object_agg(s::text, (room ->> s::text)::integer - 1), '{}'::jsonb)
        into room
      from unnest(r.scope) as s
      where room ? s::text;

      if r.plan_inactive_at is not null then
        update public.loyalty_cards set plan_inactive_at = null where id = r.id;
        action := 'reactivated';
      else
        action := 'kept';
      end if;
    elsif r.plan_inactive_at is null then
      update public.loyalty_cards set plan_inactive_at = stamp_at where id = r.id;
      action := 'paused';
    else
      action := 'skipped';
    end if;

    card_id := r.id;
    card_shop_ids := r.scope;
    return next;
  end loop;
end;
$$;

comment on function public.plan_card_keep_pass(uuid[], uuid[]) is
  'Internal. Applies stamp card limits to the given cafes: chosen cards first, then newest; pauses the rest (plan_inactive_at). Returns card_id, cafes of the set it is on, action kept | paused | reactivated | skipped.';

-- Cashier seats: close open invites (newest first; a multi-cafe link
-- only drops this cafe), then remove the most recently added staff,
-- until staff + open invites fit the cafe's current limit.
create or replace function public.plan_apply_seat_limit(
  p_shop_id uuid,
  out staff_removed integer,
  out invites_closed integer
)
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  owner_uid uuid;
  lim integer;
  excess integer;
  inv record;
begin
  staff_removed := 0;
  invites_closed := 0;

  lim := public.shop_limit(p_shop_id, 'cashier_seats');
  if lim is null then
    return;
  end if;
  select c.claimant_id into owner_uid
  from public.shop_claims c
  where c.shop_id = p_shop_id
    and c.status = 'verified'
  limit 1;
  if owner_uid is null then
    return;
  end if;

  excess := public.shop_usage(p_shop_id, 'cashier_seats') - lim;
  if excess <= 0 then
    return;
  end if;

  for inv in
    select i.id, i.shop_ids
    from public.shop_staff_invites i
    where i.created_by = owner_uid
      and i.used_at is null
      and i.revoked_at is null
      and i.expires_at > now()
      and p_shop_id = any (i.shop_ids)
    order by i.created_at desc, i.id
    for update
  loop
    exit when excess <= 0;
    if cardinality(inv.shop_ids) > 1 then
      update public.shop_staff_invites
      set shop_ids = array_remove(shop_ids, p_shop_id)
      where id = inv.id;
    else
      update public.shop_staff_invites
      set revoked_at = now()
      where id = inv.id;
    end if;
    invites_closed := invites_closed + 1;
    excess := excess - 1;
  end loop;

  if excess > 0 then
    with doomed as (
      select st.user_id
      from public.shop_staff st
      where st.shop_id = p_shop_id
        and st.status = 'active'
        and st.invited_by = owner_uid
      order by st.created_at desc, st.user_id desc
      limit excess
    )
    update public.shop_staff st
    set status = 'removed',
        removed_at = now(),
        removed_by = null,
        updated_at = now()
    from doomed
    where st.shop_id = p_shop_id
      and st.user_id = doomed.user_id;
    get diagnostics staff_removed = row_count;
  end if;
end;
$$;

comment on function public.plan_apply_seat_limit(uuid) is
  'Internal. Fits staff + open invites to the cafe''s cashier_seats limit: closes newest invites, then removes newest staff (status removed, removed_by null). Accounts are untouched.';

-- Gallery: keep the first <limit> photos (display order), move the rest
-- to plan_shop_downgrade_state.hidden_photo_keys. Returns how many were
-- hidden. Storage objects are not touched.
create or replace function public.plan_apply_gallery_limit(p_shop_id uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  lim integer;
  keys text[];
  kept text[];
  extra text[];
begin
  lim := public.shop_limit(p_shop_id, 'gallery_photos');
  if lim is null then
    return 0;
  end if;
  select coalesce(s.gallery_object_keys, '{}'::text[]) into keys
  from public.shops s
  where s.id = p_shop_id
  for update;
  if keys is null or cardinality(keys) <= lim then
    return 0;
  end if;

  kept := case when lim = 0 then '{}'::text[] else keys[1:lim] end;
  extra := keys[lim + 1:cardinality(keys)];

  update public.shops
  set gallery_object_keys = kept
  where id = p_shop_id;

  insert into public.plan_shop_downgrade_state as st (shop_id, hidden_photo_keys, gallery_photo_limit, updated_at)
  values (p_shop_id, extra, lim, now())
  on conflict (shop_id) do update
    set hidden_photo_keys = (
          select coalesce(array_agg(k order by o), '{}'::text[])
          from (
            select k, min(o) as o
            from unnest(st.hidden_photo_keys || excluded.hidden_photo_keys) with ordinality as u (k, o)
            group by k
          ) d
        ),
        gallery_photo_limit = excluded.gallery_photo_limit,
        updated_at = now();

  return cardinality(extra);
end;
$$;

comment on function public.plan_apply_gallery_limit(uuid) is
  'Internal. Hides gallery photos beyond the cafe''s gallery_photos limit (moved to plan_shop_downgrade_state.hidden_photo_keys, not deleted).';

-- Restore paused cards (newest first) and hidden photos up to the
-- cafe's current limits. Without p_force, only when the current limit
-- is higher than the baseline stored in plan_shop_downgrade_state.
create or replace function public.plan_restore_shop(p_shop_id uuid, p_force boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  big constant integer := 2147483647;
  gallery_ceiling constant integer := 8; -- shops_gallery_len (20261114_owner_cafe_media.sql)
  st public.plan_shop_downgrade_state;
  card_lim integer := public.shop_limit(p_shop_id, 'stamp_cards');
  gal_lim integer := public.shop_limit(p_shop_id, 'gallery_photos');
  room integer;
  c record;
  restored uuid[] := '{}';
  visible text[];
  back text[] := '{}';
  remaining text[];
begin
  perform set_config('app.loyalty_rpc', 'on', true);
  select * into st from public.plan_shop_downgrade_state where shop_id = p_shop_id for update;
  if st.shop_id is null and not coalesce(p_force, false) then
    return jsonb_build_object('shop_id', p_shop_id, 'cards_restored', 0, 'card_ids', '[]'::jsonb, 'photos_restored', 0);
  end if;

  -- Stamp cards
  if coalesce(p_force, false) or coalesce(card_lim, big) > coalesce(st.stamp_card_limit, big) then
    room := coalesce(card_lim, big) - public.shop_usage(p_shop_id, 'stamp_cards');
    for c in
      select lc.id
      from public.loyalty_card_shops cs
      join public.loyalty_cards lc on lc.id = cs.card_id
      where cs.shop_id = p_shop_id
        and lc.plan_inactive_at is not null
        and lc.enabled
        and lc.cancelled_at is null
        and lc.ends_at > now()
      order by lc.created_at desc, lc.id
    loop
      exit when room <= 0;
      -- A shared card needs room at each of its other cafes too.
      if exists (
        select 1
        from public.loyalty_card_shops o
        where o.card_id = c.id
          and o.shop_id <> p_shop_id
          and public.shop_limit(o.shop_id, 'stamp_cards') is not null
          and public.shop_usage(o.shop_id, 'stamp_cards') >= public.shop_limit(o.shop_id, 'stamp_cards')
      ) then
        continue;
      end if;
      update public.loyalty_cards set plan_inactive_at = null where id = c.id;
      restored := restored || c.id;
      room := room - 1;
    end loop;
    if st.shop_id is not null then
      update public.plan_shop_downgrade_state
      set stamp_card_limit = card_lim, updated_at = now()
      where shop_id = p_shop_id;
    end if;
  end if;

  -- Gallery photos
  if st.shop_id is not null
     and cardinality(st.hidden_photo_keys) > 0
     and (coalesce(p_force, false) or coalesce(gal_lim, big) > coalesce(st.gallery_photo_limit, big)) then
    select coalesce(s.gallery_object_keys, '{}'::text[]) into visible
    from public.shops s where s.id = p_shop_id for update;
    room := least(coalesce(gal_lim, gallery_ceiling), gallery_ceiling) - cardinality(visible);
    select coalesce(array_agg(k order by o), '{}'::text[]) into back
    from (
      select k, o
      from unnest(st.hidden_photo_keys) with ordinality as u (k, o)
      where k <> all (visible)
      order by o
      limit greatest(room, 0)
    ) x;
    select coalesce(array_agg(k order by o), '{}'::text[]) into remaining
    from unnest(st.hidden_photo_keys) with ordinality as u (k, o)
    where k <> all (visible)
      and k <> all (back);
    if cardinality(back) > 0 then
      update public.shops
      set gallery_object_keys = visible || back
      where id = p_shop_id;
    end if;
    update public.plan_shop_downgrade_state
    set hidden_photo_keys = remaining,
        gallery_photo_limit = gal_lim,
        updated_at = now()
    where shop_id = p_shop_id;
  elsif st.shop_id is not null
     and (coalesce(p_force, false) or coalesce(gal_lim, big) > coalesce(st.gallery_photo_limit, big)) then
    update public.plan_shop_downgrade_state
    set gallery_photo_limit = gal_lim, updated_at = now()
    where shop_id = p_shop_id;
  end if;

  return jsonb_build_object(
    'shop_id', p_shop_id,
    'cards_restored', cardinality(restored),
    'card_ids', to_jsonb(restored),
    'photos_restored', cardinality(back)
  );
end;
$$;

comment on function public.plan_restore_shop(uuid, boolean) is
  'Internal. Clears plan_inactive_at on paused cards (newest first) and shows hidden photos again, up to the cafe''s current limits. Without p_force only when a limit went up since the cafe was limited.';

-- One owner notification when a cafe goes into grace while over the
-- plan it will fall to. Dedupe: plan.grace:<subscription>:<shop>.
create or replace function public.plan_downgrade_grace_notices(p_shop_ids uuid[] default null)
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  r record;
  p record;
  target text;
  card_lim integer;
  seat_lim integer;
  gal_lim integer;
  over_cards integer;
  over_seats integer;
  over_photos integer;
  shop_name text;
  target_label text;
  sent integer := 0;
  parts text[];
begin
  for r in
    select distinct ss.shop_id, s.id as subscription_id, s.owner_id
    from public.owner_subscriptions s
    join public.owner_subscription_shops ss on ss.subscription_id = s.id
    join public.shop_claims c
      on c.shop_id = ss.shop_id
     and c.claimant_id = s.owner_id
     and c.status = 'verified'
    where s.status = 'active'
      and s.ends_at is not null
      and s.ends_at <= now()
      and (p_shop_ids is null or ss.shop_id = any (p_shop_ids))
      and public.plan_subscription_coverage_end(s.status, s.ends_at, s.grace_until, s.cancelled_at) > now()
      and not exists (
        select 1 from public.notifications n
        where n.recipient_id = s.owner_id
          and n.dedupe_key = 'plan.grace:' || s.id || ':' || ss.shop_id
      )
  loop
    select * into p from public.plan_effective(r.shop_id);
    if not coalesce(p.in_grace, false) or p.subscription_id is distinct from r.subscription_id then
      continue;
    end if;
    target := public.plan_tier_at(r.shop_id, p.grace_until, r.subscription_id);
    card_lim := public.plan_limit_value(target, r.shop_id, 'stamp_cards');
    seat_lim := public.plan_limit_value(target, r.shop_id, 'cashier_seats');
    gal_lim := public.plan_limit_value(target, r.shop_id, 'gallery_photos');
    over_cards := case when card_lim is null then 0 else greatest(public.shop_usage(r.shop_id, 'stamp_cards') - card_lim, 0) end;
    over_seats := case when seat_lim is null then 0 else greatest(public.shop_usage(r.shop_id, 'cashier_seats') - seat_lim, 0) end;
    over_photos := case when gal_lim is null then 0 else greatest(public.shop_usage(r.shop_id, 'gallery_photos') - gal_lim, 0) end;
    if over_cards + over_seats + over_photos = 0 then
      continue;
    end if;

    select s.name into shop_name from public.shops s where s.id = r.shop_id;
    select coalesce(nullif(btrim(t.label), ''), initcap(target)) into target_label
    from public.plan_tiers t where t.code = target;
    target_label := coalesce(target_label, initcap(target));

    parts := '{}';
    if over_cards > 0 then
      parts := parts || ('choose up to ' || card_lim || ' stamp card' || case when card_lim = 1 then '' else 's' end
        || ' to keep running (if you don''t, we keep the newest)');
    end if;
    if over_seats > 0 then
      parts := parts || (case when seat_lim = 0 then 'counter staff will lose access'
        else 'counter staff above ' || seat_lim || ' will lose access' end);
    end if;
    if over_photos > 0 then
      parts := parts || ('photos after the first ' || gal_lim || ' will be hidden');
    end if;

    begin
      if public.notify(
        r.owner_id,
        'plan.grace_started',
        'owner',
        shop_name || ' moves to ' || target_label || ' on '
          || to_char(p.grace_until at time zone 'Asia/Manila', 'Mon FMDD, YYYY'),
        'Your plan for ' || shop_name || ' has ended and you are in the grace period. Before '
          || to_char(p.grace_until at time zone 'Asia/Manila', 'Mon FMDD, YYYY')
          || ', ' || array_to_string(parts, '; ')
          || '. Nothing is deleted: customers keep their stamps and rewards, and upgrading brings everything back.',
        '/owner/plan',
        jsonb_build_object(
          'shop_id', r.shop_id,
          'subscription_id', r.subscription_id,
          'grace_until', p.grace_until,
          'tier_after', target,
          'over', jsonb_build_object('stamp_cards', over_cards, 'cashier_seats', over_seats, 'gallery_photos', over_photos)
        ),
        'plan.grace:' || r.subscription_id || ':' || r.shop_id
      ) is not null then
        sent := sent + 1;
      end if;
    exception when others then
      raise warning 'plan grace notice failed for %: %', r.shop_id, sqlerrm;
    end;
  end loop;
  return sent;
end;
$$;

comment on function public.plan_downgrade_grace_notices(uuid[]) is
  'Internal. Notifies owners once per (subscription, cafe) when grace starts and the cafe is over the plan it will fall to.';

-- =========================================================
-- The job
-- =========================================================

-- Core run, for every cafe (p_shop_ids null) or a few (lazy owner
-- calls). Order: grace notices, due downgrades, restores. Safe to run
-- any number of times.
create or replace function public.plan_downgrade_run(p_shop_ids uuid[] default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  big constant integer := 2147483647;
  due_shops uuid[];
  due_subs uuid[];
  restore_shops uuid[];
  pass jsonb := '[]'::jsonb;
  d record;
  kept uuid[];
  paused uuid[];
  seats record;
  photos integer;
  chose boolean;
  card_lim integer;
  seat_lim integer;
  gal_lim integer;
  tier_now text;
  tier_label text;
  shop_name text;
  parts text[];
  res jsonb;
  n_grace integer := 0;
  n_pairs integer := 0;
  n_paused integer := 0;
  n_staff integer := 0;
  n_invites integer := 0;
  n_photos integer := 0;
  n_restored_cafes integer := 0;
  n_cards_restored integer := 0;
  n_photos_restored integer := 0;
begin
  perform set_config('app.loyalty_rpc', 'on', true);

  n_grace := public.plan_downgrade_grace_notices(p_shop_ids);

  -- Cheap check without locks; most calls stop here.
  if not exists (select 1 from public.plan_downgrade_due(p_shop_ids))
     and not exists (
       select 1
       from public.plan_shop_downgrade_state st
       where (p_shop_ids is null or st.shop_id = any (p_shop_ids))
         and (
           cardinality(st.hidden_photo_keys) > 0
           or exists (
             select 1
             from public.loyalty_card_shops cs
             join public.loyalty_cards c on c.id = cs.card_id
             where cs.shop_id = st.shop_id
               and c.plan_inactive_at is not null
               and c.enabled
               and c.cancelled_at is null
               and c.ends_at > now()
           )
         )
     ) then
    return jsonb_build_object(
      'grace_notices', n_grace, 'downgraded', 0, 'cards_paused', 0, 'staff_removed', 0,
      'invites_closed', 0, 'photos_hidden', 0, 'restored_cafes', 0, 'cards_restored', 0,
      'photos_restored', 0
    );
  end if;

  -- One run at a time, then the per-cafe card locks.
  perform pg_advisory_xact_lock(hashtextextended('plan_downgrade_run', 0));

  select
    coalesce(array_agg(x.shop_id order by x.shop_id, x.subscription_id), '{}'::uuid[]),
    coalesce(array_agg(x.subscription_id order by x.shop_id, x.subscription_id), '{}'::uuid[])
    into due_shops, due_subs
  from public.plan_downgrade_due(p_shop_ids) x;

  select coalesce(array_agg(st.shop_id order by st.shop_id), '{}'::uuid[])
    into restore_shops
  from public.plan_shop_downgrade_state st
  where (p_shop_ids is null or st.shop_id = any (p_shop_ids));

  perform public.plan_lock_shops(due_shops || restore_shops);

  -- --- Downgrades ---
  if cardinality(due_shops) > 0 then
    -- Claim the pairs first (the event row is the idempotency key).
    insert into public.plan_downgrade_events (
      subscription_id, shop_id, owner_id, coverage_ended_at, tier_after,
      stamp_card_limit, cashier_seat_limit, gallery_photo_limit
    )
    select x.subscription_id, x.shop_id, x.owner_id, x.coverage_ended_at,
      (select e.tier from public.plan_effective(x.shop_id) e),
      public.shop_limit(x.shop_id, 'stamp_cards'),
      public.shop_limit(x.shop_id, 'cashier_seats'),
      public.shop_limit(x.shop_id, 'gallery_photos')
    from public.plan_downgrade_due(p_shop_ids) x
    on conflict (subscription_id, shop_id) do nothing;

    select coalesce(jsonb_agg(jsonb_build_object(
        'card_id', p.card_id,
        'shops', to_jsonb(p.card_shop_ids),
        'action', p.action
      )), '[]'::jsonb)
      into pass
    from public.plan_card_keep_pass(due_shops, due_subs) p;

    for d in
      select e.*
      from public.plan_downgrade_events e
      join unnest(due_shops, due_subs) as x (x_shop, x_sub)
        on x.x_shop = e.shop_id and x.x_sub = e.subscription_id
      order by e.shop_id, e.subscription_id
    loop
      n_pairs := n_pairs + 1;

      select coalesce(array_agg((j ->> 'card_id')::uuid), '{}'::uuid[]) into kept
      from jsonb_array_elements(pass) j
      where j ->> 'action' in ('kept', 'reactivated')
        and (j -> 'shops') ? d.shop_id::text;
      select coalesce(array_agg((j ->> 'card_id')::uuid), '{}'::uuid[]) into paused
      from jsonb_array_elements(pass) j
      where j ->> 'action' = 'paused'
        and (j -> 'shops') ? d.shop_id::text;

      select exists (
        select 1
        from public.plan_downgrade_card_choices ch
        join public.loyalty_card_shops cs on cs.card_id = ch.card_id and cs.shop_id = d.shop_id
        where ch.subscription_id = d.subscription_id
      ) into chose;

      select * into seats from public.plan_apply_seat_limit(d.shop_id);
      photos := public.plan_apply_gallery_limit(d.shop_id);

      card_lim := public.shop_limit(d.shop_id, 'stamp_cards');
      seat_lim := public.shop_limit(d.shop_id, 'cashier_seats');
      gal_lim := public.shop_limit(d.shop_id, 'gallery_photos');

      -- Baselines for restore (limits in force now).
      insert into public.plan_shop_downgrade_state as st (shop_id, stamp_card_limit, gallery_photo_limit, updated_at)
      values (d.shop_id, card_lim, gal_lim, now())
      on conflict (shop_id) do update
        set stamp_card_limit = excluded.stamp_card_limit,
            gallery_photo_limit = excluded.gallery_photo_limit,
            updated_at = now();

      update public.plan_downgrade_events
      set choice = case when chose then 'owner' else 'default' end,
          cards_kept = kept,
          cards_paused = paused,
          staff_removed = seats.staff_removed,
          invites_closed = seats.invites_closed,
          photos_hidden = photos
      where subscription_id = d.subscription_id
        and shop_id = d.shop_id;

      n_paused := n_paused + cardinality(paused);
      n_staff := n_staff + seats.staff_removed;
      n_invites := n_invites + seats.invites_closed;
      n_photos := n_photos + photos;

      if cardinality(paused) + seats.staff_removed + seats.invites_closed + photos > 0 then
        begin
          select s.name into shop_name from public.shops s where s.id = d.shop_id;
          tier_now := d.tier_after;
          select coalesce(nullif(btrim(t.label), ''), initcap(tier_now)) into tier_label
          from public.plan_tiers t where t.code = tier_now;
          tier_label := coalesce(tier_label, initcap(tier_now));
          parts := '{}';
          if cardinality(paused) > 0 then
            parts := parts || (cardinality(paused) || ' stamp card'
              || case when cardinality(paused) = 1 then ' is' else 's are' end
              || ' paused (customers keep their stamps and can still use earned rewards)');
          end if;
          if seats.staff_removed > 0 then
            parts := parts || (seats.staff_removed || ' counter staff '
              || case when seats.staff_removed = 1 then 'member was' else 'members were' end || ' removed');
          end if;
          if seats.invites_closed > 0 then
            parts := parts || (seats.invites_closed || ' open staff invite'
              || case when seats.invites_closed = 1 then ' was' else 's were' end || ' closed');
          end if;
          if photos > 0 then
            parts := parts || (photos || ' photo' || case when photos = 1 then ' is' else 's are' end || ' hidden');
          end if;
          perform public.notify(
            d.owner_id,
            'plan.downgraded',
            'owner',
            shop_name || ' is now on ' || tier_label,
            'The grace period for ' || shop_name || ' ended. ' || initcap(left(array_to_string(parts, '; '), 1))
              || substr(array_to_string(parts, '; '), 2)
              || '. Nothing was deleted; upgrade to bring it back.',
            '/owner/plan',
            jsonb_build_object(
              'shop_id', d.shop_id,
              'subscription_id', d.subscription_id,
              'tier', tier_now,
              'cards_paused', to_jsonb(paused),
              'staff_removed', seats.staff_removed,
              'invites_closed', seats.invites_closed,
              'photos_hidden', photos
            ),
            'plan.downgraded:' || d.subscription_id || ':' || d.shop_id
          );
        exception when others then
          raise warning 'plan downgrade notice failed for %: %', d.shop_id, sqlerrm;
        end;
      end if;
    end loop;
  end if;

  -- --- Restores (a limit went up since the cafe was limited) ---
  for d in
    select st.shop_id
    from public.plan_shop_downgrade_state st
    where st.shop_id = any (restore_shops)
      and (
        cardinality(st.hidden_photo_keys) > 0
        or exists (
          select 1
          from public.loyalty_card_shops cs
          join public.loyalty_cards c on c.id = cs.card_id
          where cs.shop_id = st.shop_id
            and c.plan_inactive_at is not null
            and c.enabled
            and c.cancelled_at is null
            and c.ends_at > now()
        )
      )
      and (
        coalesce(public.shop_limit(st.shop_id, 'stamp_cards'), big) > coalesce(st.stamp_card_limit, big)
        or coalesce(public.shop_limit(st.shop_id, 'gallery_photos'), big) > coalesce(st.gallery_photo_limit, big)
      )
    order by st.shop_id
  loop
    res := public.plan_restore_shop(d.shop_id, false);
    if (res ->> 'cards_restored')::integer + (res ->> 'photos_restored')::integer > 0 then
      n_restored_cafes := n_restored_cafes + 1;
      n_cards_restored := n_cards_restored + (res ->> 'cards_restored')::integer;
      n_photos_restored := n_photos_restored + (res ->> 'photos_restored')::integer;
      perform public.plan_notify_restore(d.shop_id, res);
    end if;
  end loop;

  return jsonb_build_object(
    'grace_notices', n_grace,
    'downgraded', n_pairs,
    'cards_paused', n_paused,
    'staff_removed', n_staff,
    'invites_closed', n_invites,
    'photos_hidden', n_photos,
    'restored_cafes', n_restored_cafes,
    'cards_restored', n_cards_restored,
    'photos_restored', n_photos_restored
  );
end;
$$;

comment on function public.plan_downgrade_run(uuid[]) is
  'Internal. One pass of the downgrade job for every cafe (null) or the given cafes: grace notices, due downgrades (once per subscription and cafe), restores. Returns counts.';

-- Owner notification after a restore. Dedupe per restore moment.
create or replace function public.plan_notify_restore(p_shop_id uuid, p_result jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  owner_uid uuid;
  shop_name text;
  n_cards integer := coalesce((p_result ->> 'cards_restored')::integer, 0);
  n_photos integer := coalesce((p_result ->> 'photos_restored')::integer, 0);
  parts text[] := '{}';
begin
  if n_cards + n_photos = 0 then
    return;
  end if;
  select c.claimant_id into owner_uid
  from public.shop_claims c
  where c.shop_id = p_shop_id and c.status = 'verified'
  limit 1;
  select s.name into shop_name from public.shops s where s.id = p_shop_id;
  if n_cards > 0 then
    parts := parts || (n_cards || ' paused stamp card' || case when n_cards = 1 then ' is' else 's are' end || ' running again');
  end if;
  if n_photos > 0 then
    parts := parts || (n_photos || ' hidden photo' || case when n_photos = 1 then ' is' else 's are' end || ' showing again');
  end if;
  begin
    perform public.notify(
      owner_uid,
      'plan.restored',
      'owner',
      'Welcome back to more at ' || shop_name,
      'Your plan for ' || shop_name || ' allows more again: ' || array_to_string(parts, ' and ')
        || '. Customers can collect stamps on restored cards right away.',
      '/owner/stamp-cards',
      jsonb_build_object('shop_id', p_shop_id) || p_result,
      'plan.restored:' || p_shop_id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS')
    );
  exception when others then
    raise warning 'plan restore notice failed for %: %', p_shop_id, sqlerrm;
  end;
end;
$$;

-- Job entry point: pg_cron / service role.
create or replace function public.apply_plan_downgrades()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  return public.plan_downgrade_run(null);
end;
$$;

comment on function public.apply_plan_downgrades() is
  'Downgrade job (hourly via pg_cron ''apply-plan-downgrades''): grace notices, applies each ended subscription once per cafe (pause stamp cards over the limit keeping chosen then newest, remove staff and close invites over the seat limit, hide photos over the gallery limit), and restores paused cards and photos when a cafe''s limit goes up. Idempotent. Service role only. Returns counts.';

-- For admin RPCs (#82) right after assigning or extending a plan, and
-- the service role: restore now, up to the current limits, without
-- waiting for the hourly job.
create or replace function public.restore_plan_cards(p_shop_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  res jsonb;
begin
  if p_shop_id is null then
    raise exception 'Cafe is required';
  end if;
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Admin only';
  end if;
  perform public.plan_lock_shops(array[p_shop_id]);
  res := public.plan_restore_shop(p_shop_id, true);
  perform public.plan_notify_restore(p_shop_id, res);
  return res;
end;
$$;

comment on function public.restore_plan_cards(uuid) is
  'Server only (service role, or a security definer admin RPC). Reactivates paused stamp cards (newest first) and shows hidden photos up to the cafe''s current plan limits now. Returns {shop_id, cards_restored, card_ids, photos_restored}.';

-- =========================================================
-- Owner reads and choice
-- =========================================================

-- One cafe's downgrade status (no caller check; callers check).
create or replace function public.plan_downgrade_cafe_json(p_shop_id uuid, p_owner_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  p record;
  ended record;
  shop_row public.shops;
  st public.plan_shop_downgrade_state;
  last_event public.plan_downgrade_events;
  sub_id uuid;
  target text;
  card_lim integer;
  seat_lim integer;
  gal_lim integer;
  active_n integer;
  paused_n integer;
  seats_used integer;
  photos_used integer;
  cards jsonb;
  state text;
  can_choose boolean;
begin
  select * into shop_row from public.shops where id = p_shop_id;
  select * into p from public.plan_effective(p_shop_id);
  select * into ended from public.plan_last_ended_subscription(p_shop_id);
  select * into st from public.plan_shop_downgrade_state where shop_id = p_shop_id;
  select * into last_event
  from public.plan_downgrade_events e
  where e.shop_id = p_shop_id
  order by e.applied_at desc
  limit 1;

  if coalesce(p.in_grace, false) then
    sub_id := p.subscription_id;
    target := public.plan_tier_at(p_shop_id, p.grace_until, p.subscription_id);
  else
    sub_id := ended.subscription_id;
    target := p.tier;
  end if;

  card_lim := public.plan_limit_value(target, p_shop_id, 'stamp_cards');
  seat_lim := public.plan_limit_value(target, p_shop_id, 'cashier_seats');
  gal_lim := public.plan_limit_value(target, p_shop_id, 'gallery_photos');
  seats_used := public.shop_usage(p_shop_id, 'cashier_seats');
  photos_used := public.shop_usage(p_shop_id, 'gallery_photos');

  with base as (
    select
      c.id,
      c.name,
      c.created_at,
      c.starts_at,
      c.ends_at,
      c.plan_inactive_at,
      public.loyalty_card_state(c.enabled, c.cancelled_at, c.starts_at, c.ends_at, c.plan_inactive_at) as card_state,
      (select count(*) from public.loyalty_card_shops x where x.card_id = c.id)::integer as shop_count,
      (
        sub_id is not null
        and exists (
          select 1 from public.plan_downgrade_card_choices ch
          where ch.subscription_id = sub_id
            and ch.card_id = c.id
        )
      ) as chosen
    from public.loyalty_card_shops cs
    join public.loyalty_cards c on c.id = cs.card_id
    where cs.shop_id = p_shop_id
      and c.enabled
      and c.cancelled_at is null
      and c.ends_at > now()
  ),
  ranked as (
    select
      b.*,
      case when b.plan_inactive_at is null
        then row_number() over (partition by (b.plan_inactive_at is null) order by b.created_at desc, b.id)
      end as active_rank,
      case when b.chosen or b.plan_inactive_at is null
        then row_number() over (partition by (b.chosen or b.plan_inactive_at is null) order by b.chosen desc, b.created_at desc, b.id)
      end as keep_rank
    from base b
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id,
      'title', r.name,
      'name', r.name,
      'created_at', r.created_at,
      'starts_at', r.starts_at,
      'ends_at', r.ends_at,
      'state', r.card_state,
      'plan_inactive_at', r.plan_inactive_at,
      'shared', r.shop_count > 1,
      'shop_count', r.shop_count,
      'chosen', r.chosen,
      'default_keep', r.active_rank is not null and (card_lim is null or r.active_rank <= card_lim),
      'will_keep', r.keep_rank is not null and (card_lim is null or r.keep_rank <= card_lim)
    ) order by r.created_at desc, r.id), '[]'::jsonb),
    count(*) filter (where r.plan_inactive_at is null)::integer,
    count(*) filter (where r.plan_inactive_at is not null)::integer
    into cards, active_n, paused_n
  from ranked r;

  state := case
    when coalesce(p.in_grace, false) then 'grace'
    when paused_n > 0 or cardinality(coalesce(st.hidden_photo_keys, '{}'::text[])) > 0 then 'downgraded'
    else 'ok'
  end;

  can_choose := sub_id is not null
    and jsonb_array_length(cards) > 0
    and (
      coalesce(p.in_grace, false)
      or paused_n > 0
      or (card_lim is not null and active_n > card_lim)
    );

  return jsonb_build_object(
    'shop_id', p_shop_id,
    'name', shop_row.name,
    'state', state,
    'current_tier', p.tier,
    'current_tier_label', coalesce((select nullif(btrim(t.label), '') from public.plan_tiers t where t.code = p.tier), initcap(p.tier)),
    'target_tier', target,
    'target_tier_label', coalesce((select nullif(btrim(t.label), '') from public.plan_tiers t where t.code = target), initcap(target)),
    'in_grace', coalesce(p.in_grace, false),
    'grace_ends_at', case when coalesce(p.in_grace, false) then p.grace_until else ended.coverage_ended_at end,
    'subscription_id', sub_id,
    'can_choose', can_choose,
    'needs_choice', coalesce(p.in_grace, false) and card_lim is not null and active_n > card_lim,
    'stamp_cards', jsonb_build_object(
      'limit', card_lim,
      'active', active_n,
      'paused', paused_n,
      'over_by', case when card_lim is null then 0 else greatest(active_n - card_lim, 0) end,
      'chosen_ids', coalesce((select jsonb_agg(x -> 'id') from jsonb_array_elements(cards) x where (x ->> 'chosen')::boolean), '[]'::jsonb),
      'default_keep_ids', coalesce((select jsonb_agg(x -> 'id') from jsonb_array_elements(cards) x where (x ->> 'default_keep')::boolean), '[]'::jsonb),
      'keep_ids', coalesce((select jsonb_agg(x -> 'id') from jsonb_array_elements(cards) x where (x ->> 'will_keep')::boolean), '[]'::jsonb),
      'cards', cards
    ),
    'cashier_seats', jsonb_build_object(
      'limit', seat_lim,
      'used', seats_used,
      'over_by', case when seat_lim is null then 0 else greatest(seats_used - seat_lim, 0) end
    ),
    'gallery_photos', jsonb_build_object(
      'limit', gal_lim,
      'used', photos_used,
      'over_by', case when gal_lim is null then 0 else greatest(photos_used - gal_lim, 0) end,
      'hidden_count', cardinality(coalesce(st.hidden_photo_keys, '{}'::text[])),
      'hidden_keys', to_jsonb(coalesce(st.hidden_photo_keys, '{}'::text[]))
    ),
    'last_downgrade', case when last_event.shop_id is null then null else jsonb_build_object(
      'subscription_id', last_event.subscription_id,
      'applied_at', last_event.applied_at,
      'reapplied_at', last_event.reapplied_at,
      'tier_after', last_event.tier_after,
      'choice', last_event.choice,
      'cards_paused', cardinality(last_event.cards_paused),
      'staff_removed', last_event.staff_removed,
      'invites_closed', last_event.invites_closed,
      'photos_hidden', last_event.photos_hidden
    ) end
  );
end;
$$;

comment on function public.plan_downgrade_cafe_json(uuid, uuid) is
  'Internal. Downgrade status of one cafe for my_downgrade_status / choose_downgrade_cards.';

create or replace function public.my_downgrade_status()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  owned uuid[];
  cafes jsonb;
begin
  if uid is null then
    raise exception 'Sign in to see your plan.';
  end if;

  select coalesce(array_agg(c.shop_id order by c.shop_id), '{}'::uuid[])
    into owned
  from public.shop_claims c
  where c.claimant_id = uid
    and c.status = 'verified';

  -- Lazy apply of the caller's own due cafes (the hourly job does the
  -- rest). A failure here never blocks the read.
  if cardinality(owned) > 0 then
    begin
      perform public.plan_downgrade_run(owned);
    exception when others then
      raise warning 'my_downgrade_status lazy apply failed: %', sqlerrm;
    end;
  end if;

  select coalesce(jsonb_agg(public.plan_downgrade_cafe_json(s.id, uid) order by s.name, s.id), '[]'::jsonb)
    into cafes
  from public.shops s
  where s.id = any (owned);

  return jsonb_build_object(
    'cafes', cafes,
    'needs_choice', exists (
      select 1 from jsonb_array_elements(cafes) x where (x ->> 'needs_choice')::boolean
    ),
    'grace_days', public.plan_setting_int('limits', 'grace_days', 7)
  );
end;
$$;

comment on function public.my_downgrade_status() is
  'Owner. Per verified cafe: grace state and end, plan now and after grace, stamp card limit with every not-ended card (chosen, default_keep, will_keep, state incl. inactive), cashier seat and gallery overage, hidden photos, last applied downgrade. Applies the caller''s due downgrades first.';

create or replace function public.choose_downgrade_cards(p_shop_id uuid, p_card_ids uuid[])
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  shop_name text;
  p record;
  ended record;
  sub_id uuid;
  mode text;
  target text;
  card_lim integer;
  ids uuid[];
  label text;
  bad record;
  other record;
  pass_rows integer;
  kept uuid[];
  paused uuid[];
begin
  if uid is null then
    raise exception 'Sign in to choose your stamp cards.';
  end if;
  if p_shop_id is null or not public.is_shop_owner(p_shop_id) then
    raise exception 'You can only choose cards for cafes you manage.';
  end if;
  select s.name into shop_name from public.shops s where s.id = p_shop_id;

  -- Bring the cafe up to date first (may apply a due downgrade).
  perform public.plan_downgrade_run(array[p_shop_id]);
  perform public.plan_lock_shops(array[p_shop_id]);
  perform set_config('app.loyalty_rpc', 'on', true);

  select * into p from public.plan_effective(p_shop_id);
  if coalesce(p.in_grace, false) then
    mode := 'grace';
    sub_id := p.subscription_id;
    target := public.plan_tier_at(p_shop_id, p.grace_until, p.subscription_id);
  else
    select * into ended from public.plan_last_ended_subscription(p_shop_id);
    sub_id := ended.subscription_id;
    target := p.tier;
    mode := 'after_grace';
    if sub_id is null then
      raise exception 'There is no plan change to choose cards for at %.', shop_name;
    end if;
  end if;

  card_lim := public.plan_limit_value(target, p_shop_id, 'stamp_cards');
  select coalesce(nullif(btrim(t.label), ''), initcap(target)) into label
  from public.plan_tiers t where t.code = target;
  label := coalesce(label, initcap(target));

  if mode = 'after_grace' and not (
    exists (
      select 1
      from public.loyalty_card_shops cs
      join public.loyalty_cards c on c.id = cs.card_id
      where cs.shop_id = p_shop_id
        and c.plan_inactive_at is not null
        and c.enabled and c.cancelled_at is null and c.ends_at > now()
    )
    or (card_lim is not null and public.shop_usage(p_shop_id, 'stamp_cards') > card_lim)
  ) then
    raise exception 'All stamp cards at % fit your % plan. There is nothing to choose.', shop_name, label;
  end if;

  select coalesce(array_agg(distinct x), '{}'::uuid[]) into ids
  from unnest(coalesce(p_card_ids, '{}'::uuid[])) as x
  where x is not null;

  if card_lim is not null and cardinality(ids) > card_lim then
    raise exception 'Your % plan keeps up to % stamp card% at %. Choose % or fewer.',
      label, card_lim, case when card_lim = 1 then '' else 's' end, shop_name, card_lim;
  end if;

  if exists (
    select 1
    from unnest(ids) as x
    where not exists (
      select 1
      from public.loyalty_card_shops cs
      join public.loyalty_cards c on c.id = cs.card_id
      where cs.card_id = x
        and cs.shop_id = p_shop_id
        and c.enabled
        and c.cancelled_at is null
        and c.ends_at > now()
    )
  ) then
    raise exception 'Choose stamp cards that are running at %.', shop_name;
  end if;

  -- Shared cards: the choice must also fit the other cafes of the same
  -- subscription that the chosen cards are on.
  for other in
    select distinct cs.shop_id
    from public.loyalty_card_shops cs
    join public.owner_subscription_shops oss
      on oss.shop_id = cs.shop_id
     and oss.subscription_id = sub_id
    where cs.card_id = any (ids)
      and cs.shop_id <> p_shop_id
      and public.is_shop_owner(cs.shop_id)
  loop
    select
      o.shop_id,
      (select s.name from public.shops s where s.id = o.shop_id) as name,
      public.plan_limit_value(
        case when mode = 'grace' then public.plan_tier_at(o.shop_id, p.grace_until, sub_id)
             else (select e.tier from public.plan_effective(o.shop_id) e) end,
        o.shop_id,
        'stamp_cards'
      ) as lim,
      (
        select count(distinct cs2.card_id)
        from public.loyalty_card_shops cs2
        where cs2.shop_id = o.shop_id
          and (
            cs2.card_id = any (ids)
            or (
              exists (
                select 1 from public.plan_downgrade_card_choices ch
                where ch.subscription_id = sub_id and ch.card_id = cs2.card_id
              )
              and not exists (
                select 1 from public.loyalty_card_shops cs3
                where cs3.card_id = cs2.card_id and cs3.shop_id = p_shop_id
              )
            )
          )
      )::integer as chosen_there
      into bad
    from (select other.shop_id) o;
    if bad.lim is not null and bad.chosen_there > bad.lim then
      raise exception 'A chosen card is also on %, where your plan keeps up to % stamp card%. Change the choice for % first.',
        bad.name, bad.lim, case when bad.lim = 1 then '' else 's' end, bad.name;
    end if;
  end loop;

  -- Replace the decision for every card on this cafe.
  delete from public.plan_downgrade_card_choices ch
  using public.loyalty_card_shops cs
  where ch.subscription_id = sub_id
    and cs.card_id = ch.card_id
    and cs.shop_id = p_shop_id;

  insert into public.plan_downgrade_card_choices (subscription_id, card_id, chosen_by)
  select sub_id, x, uid
  from unnest(ids) as x
  on conflict (subscription_id, card_id) do update
    set chosen_by = excluded.chosen_by,
        created_at = now();

  -- After grace the choice applies now.
  if mode = 'after_grace' then
    select
      coalesce(array_agg(k.card_id) filter (where k.action in ('kept', 'reactivated')), '{}'::uuid[]),
      coalesce(array_agg(k.card_id) filter (where k.action = 'paused'), '{}'::uuid[])
      into kept, paused
    from public.plan_card_keep_pass(array[p_shop_id], array[sub_id]) k;

    update public.plan_downgrade_events
    set reapplied_at = now(),
        choice = case when cardinality(ids) > 0 then 'owner' else 'default' end,
        cards_kept = kept,
        cards_paused = (
          select coalesce(array_agg(distinct x), '{}'::uuid[])
          from unnest(cards_paused || paused) as x
          where x <> all (kept)
        )
    where subscription_id = sub_id
      and shop_id = p_shop_id;
  end if;

  perform public.admin_write_audit(
    'plan.downgrade_cards_chosen',
    'shop',
    p_shop_id::text,
    jsonb_build_object('subscription_id', sub_id, 'card_ids', to_jsonb(ids), 'mode', mode)
  );

  return public.plan_downgrade_cafe_json(p_shop_id, uid)
    || jsonb_build_object('applied_now', mode = 'after_grace');
end;
$$;

comment on function public.choose_downgrade_cards(uuid, uuid[]) is
  'Owner. Choose which stamp cards keep running at a cafe after a downgrade (at most the plan limit; empty = default, newest first). During grace it is saved for the job; after grace it applies at once (chosen paused cards come back, others are paused). Returns the cafe entry of my_downgrade_status plus applied_now.';

-- =========================================================
-- Upgrade requests
-- =========================================================

create or replace function public.request_plan_upgrade(
  p_tier text,
  p_message text,
  p_shop_id uuid default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  tier_row public.plan_tiers;
  clean_message text := nullif(btrim(coalesce(p_message, '')), '');
  current_rank integer;
  current_label text;
  owner_name text;
  shop_name text;
  saved public.plan_requests;
begin
  if uid is null then
    raise exception 'Sign in to request an upgrade.';
  end if;
  if public.is_admin() then
    raise exception 'Admins cannot request a plan. Use the admin portal instead.';
  end if;

  select * into tier_row from public.plan_tiers t where t.code = lower(btrim(coalesce(p_tier, '')));
  if tier_row.code is null then
    raise exception 'Choose a plan to request.';
  end if;
  if clean_message is not null and char_length(clean_message) > 500 then
    raise exception 'Keep your message under 500 characters.';
  end if;

  -- Current plan: the cafe's, or the lowest across the caller's cafes.
  -- A cafe in grace counts as the plan it falls to, so renewing works.
  if p_shop_id is not null then
    if not public.is_shop_owner(p_shop_id) then
      raise exception 'You can only request a plan for cafes you manage.';
    end if;
  elsif not exists (
    select 1 from public.shop_claims c
    where c.claimant_id = uid and c.status = 'verified'
  ) then
    raise exception 'Claim your cafe first, then request an upgrade.';
  end if;

  select x.rank, x.label
    into current_rank, current_label
  from (
    select
      coalesce(t.sort_order, 0) as rank,
      coalesce(nullif(btrim(t.label), ''), initcap(x2.tier)) as label
    from (
      select
        case when e.in_grace then public.plan_tier_at(c.shop_id, e.grace_until, e.subscription_id) else e.tier end as tier
      from public.shop_claims c
      cross join lateral public.plan_effective(c.shop_id) e
      where c.claimant_id = uid
        and c.status = 'verified'
        and (p_shop_id is null or c.shop_id = p_shop_id)
    ) x2
    left join public.plan_tiers t on t.code = x2.tier
  ) x
  order by x.rank asc
  limit 1;

  if tier_row.sort_order <= coalesce(current_rank, 0) then
    raise exception 'You are already on % or higher. Choose a plan above %.', current_label, current_label;
  end if;

  if exists (
    select 1 from public.plan_requests r
    where r.owner_id = uid
      and r.status in ('open', 'contacted')
  ) then
    raise exception 'You already have an upgrade request in progress. We will be in touch soon.';
  end if;

  begin
    insert into public.plan_requests (owner_id, requested_tier, shop_id, message, status)
    values (uid, tier_row.code, p_shop_id, clean_message, 'open')
    returning * into saved;
  exception when unique_violation then
    raise exception 'You already have an upgrade request in progress. We will be in touch soon.';
  end;

  begin
    select nullif(btrim(pr.display_name), '') into owner_name from public.profiles pr where pr.id = uid;
    select s.name into shop_name from public.shops s where s.id = p_shop_id;
    perform public.notify_staff(
      array['admin'],
      'staff.plan_request',
      'Upgrade request: ' || tier_row.label,
      coalesce(owner_name, 'A cafe owner') || ' asked for ' || tier_row.label
        || coalesce(' for ' || shop_name, '') || '.'
        || coalesce(' "' || left(clean_message, 140) || case when char_length(clean_message) > 140 then '…' else '' end || '"', ''),
      '/admin/owners',
      jsonb_build_object('request_id', saved.id, 'owner_id', uid, 'tier', tier_row.code, 'shop_id', p_shop_id),
      'staff.plan_request:' || saved.id
    );
  exception when others then
    raise warning 'request_plan_upgrade admin notice failed: %', sqlerrm;
  end;

  return jsonb_build_object(
    'id', saved.id,
    'requested_tier', saved.requested_tier,
    'shop_id', saved.shop_id,
    'message', saved.message,
    'status', saved.status,
    'created_at', saved.created_at
  );
end;
$$;

comment on function public.request_plan_upgrade(text, text, uuid) is
  'Owner upgrade request (manual sales queue). Tier must exist and rank above the caller''s current plan (the cafe''s, or the lowest of their cafes; a cafe in grace counts as the plan it falls to). One open or contacted request per owner. Message up to 500 characters. Notifies admins. Returns {id, requested_tier, shop_id, message, status, created_at}.';

-- =========================================================
-- Privileges
-- =========================================================
revoke all on function public.plan_subscription_coverage_end(text, timestamptz, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.plan_tier_at(uuid, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.plan_last_ended_subscription(uuid) from public, anon, authenticated;
revoke all on function public.plan_downgrade_due(uuid[]) from public, anon, authenticated;
revoke all on function public.plan_lock_shops(uuid[]) from public, anon, authenticated;
revoke all on function public.plan_card_keep_pass(uuid[], uuid[]) from public, anon, authenticated;
revoke all on function public.plan_apply_seat_limit(uuid) from public, anon, authenticated;
revoke all on function public.plan_apply_gallery_limit(uuid) from public, anon, authenticated;
revoke all on function public.plan_restore_shop(uuid, boolean) from public, anon, authenticated;
revoke all on function public.plan_downgrade_grace_notices(uuid[]) from public, anon, authenticated;
revoke all on function public.plan_downgrade_run(uuid[]) from public, anon, authenticated;
revoke all on function public.plan_notify_restore(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.plan_downgrade_cafe_json(uuid, uuid) from public, anon, authenticated;

revoke all on function public.apply_plan_downgrades() from public, anon, authenticated;
revoke all on function public.restore_plan_cards(uuid) from public, anon, authenticated;
grant execute on function public.apply_plan_downgrades() to service_role;
grant execute on function public.restore_plan_cards(uuid) to service_role;

revoke all on function public.my_downgrade_status() from public, anon;
revoke all on function public.choose_downgrade_cards(uuid, uuid[]) from public, anon;
revoke all on function public.request_plan_upgrade(text, text, uuid) from public, anon;
grant execute on function public.my_downgrade_status() to authenticated;
grant execute on function public.choose_downgrade_cards(uuid, uuid[]) to authenticated;
grant execute on function public.request_plan_upgrade(text, text, uuid) to authenticated;

-- =========================================================
-- Schedule (pg_cron, hourly), same pattern as
-- 20261128_shop_traffic_retention.sql
-- =========================================================
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron is not available. Schedule select public.apply_plan_downgrades() hourly elsewhere.';
    return;
  end if;

  create extension if not exists pg_cron;

  if exists (select 1 from cron.job where jobname = 'apply-plan-downgrades') then
    perform cron.unschedule('apply-plan-downgrades');
  end if;
  perform cron.schedule(
    'apply-plan-downgrades',
    '11 * * * *',
    'select public.apply_plan_downgrades()'
  );
exception when others then
  raise notice 'Could not schedule apply-plan-downgrades with pg_cron (%). Run select public.apply_plan_downgrades() hourly elsewhere.', sqlerrm;
end;
$$;

notify pgrst, 'reload schema';
