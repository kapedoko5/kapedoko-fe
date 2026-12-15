-- =========================================================
-- KapéDoko — Stamp cards: owner, customer, and counter RPCs
-- =========================================================
-- Run AFTER 20261212_shop_staff.sql (which runs after
-- 20261212_loyalty_cards.sql and 20261212_loyalty_notifications.sql).
-- Then run 20261213_loyalty_rpcs_admin.sql.
-- Safe to re-run. Functions only; no table is changed.
--
-- Every client RPC:
--   * requires auth.uid() (anon has no EXECUTE at all),
--   * checks is_shop_owner / is_shop_staff on the server,
--   * never trusts a client shop list beyond filtering it
--     through ownership (p_all_cafes is resolved here),
--   * returns only the caller's own rows, or, for the counter,
--     a customer's first name + last initial and card progress.
--
-- Owner     save_owner_loyalty_card, end_owner_loyalty_card,
--           list_my_loyalty_cards
-- Customer  join_loyalty_card, list_my_wallet, archive_wallet_card
-- Counter   lookup_loyalty_qr, add_loyalty_stamps,
--           undo_loyalty_stamps, redeem_loyalty_voucher
--
-- QR payloads: kd:card:<qr_token>, kd:voucher:<token>, or a
-- typed short code (KD-7Q4M2XHB; case, spaces, dashes and the
-- KD- prefix are optional).
--
-- Guessing: a code for a card or voucher that is not on the
-- caller's cafe gets exactly the same answer as a code that does
-- not exist. Typed codes, bare tokens and anything that finds
-- nothing count against a per-user limit (loyalty_throttle_hit,
-- 30 a minute).
--
-- Visits: max_stamps_per_visit holds over a rolling 30 minutes
-- per customer and card (all cycles), not per call.
--
-- Concurrency: add/undo/redeem take pg_advisory_xact_lock per
-- enrollment (same pattern as 20261026_shop_busyness_cooldown_lock)
-- and add_loyalty_stamps is idempotent on p_idempotency_key
-- (same pattern as submit_cafe_audit). Redeem is one atomic
-- UPDATE ... WHERE status = 'issued' AND expires_at > now().
-- =========================================================

-- --- Internal helpers (no API role can execute these) ---

create or replace function public.loyalty_card_json(p_card public.loyalty_cards)
returns jsonb
language sql
stable
set search_path = public
as $$
  select (to_jsonb(p_card) - 'created_by' - 'updated_by')
    || jsonb_build_object(
      'state',
      public.loyalty_card_state(p_card.enabled, p_card.cancelled_at, p_card.starts_at, p_card.ends_at)
    );
$$;

create or replace function public.loyalty_rewards_json(p_card_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object('id', r.id, 'at_stamp', r.at_stamp, 'title', r.title, 'details', r.details)
      order by r.at_stamp
    ),
    '[]'::jsonb
  )
  from public.loyalty_rewards r
  where r.card_id = p_card_id;
$$;

create or replace function public.loyalty_next_reward_json(p_card_id uuid, p_stamps integer)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('id', r.id, 'at_stamp', r.at_stamp, 'title', r.title)
  from public.loyalty_rewards r
  where r.card_id = p_card_id
    and r.at_stamp > coalesce(p_stamps, 0)
  order by r.at_stamp
  limit 1;
$$;

-- Parses a scanned or typed payload. Exactly one of
-- enrollment_id / voucher_id is set when found; kind is
-- 'card', 'voucher', or 'unknown'.
create or replace function public.loyalty_resolve_payload(
  p_payload text,
  out kind text,
  out enrollment_id uuid,
  out voucher_id uuid
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  clean text := btrim(coalesce(p_payload, ''));
  v_token text;
  v_code text;
begin
  kind := 'unknown';
  if clean = '' or char_length(clean) > 200 then
    return;
  end if;

  if lower(left(clean, 8)) = 'kd:card:' then
    v_token := substr(clean, 9);
    if v_token ~ '^[A-Za-z0-9_-]{22,64}$' then
      select e.id into enrollment_id from public.loyalty_enrollments e where e.qr_token = v_token;
    end if;
    if enrollment_id is not null then
      kind := 'card';
    end if;
    return;
  end if;

  if lower(left(clean, 11)) = 'kd:voucher:' then
    v_token := substr(clean, 12);
    if v_token ~ '^[A-Za-z0-9_-]{22,64}$' then
      select v.id into voucher_id from public.loyalty_vouchers v where v.token = v_token;
    end if;
    if voucher_id is not null then
      kind := 'voucher';
    end if;
    return;
  end if;

  -- Typed short code: KD-7Q4M2XHB, kd 7q4m 2xhb, 7Q4M2XHB ...
  v_code := upper(regexp_replace(clean, '[\s-]+', '', 'g'));
  if char_length(v_code) = 10 and left(v_code, 2) = 'KD' then
    v_code := substr(v_code, 3);
  end if;
  if v_code ~ '^[2-9A-HJKMNP-Z]{8}$' then
    v_code := 'KD-' || v_code;
    select e.id into enrollment_id from public.loyalty_enrollments e where e.short_code = v_code;
    if enrollment_id is not null then
      kind := 'card';
      return;
    end if;
    select v.id into voucher_id from public.loyalty_vouchers v where v.short_code = v_code;
    if voucher_id is not null then
      kind := 'voucher';
    end if;
    return;
  end if;

  -- Bare token (a QR app that dropped the prefix).
  if clean ~ '^[A-Za-z0-9_-]{22,64}$' then
    select e.id into enrollment_id from public.loyalty_enrollments e where e.qr_token = clean;
    if enrollment_id is not null then
      kind := 'card';
      return;
    end if;
    select v.id into voucher_id from public.loyalty_vouchers v where v.token = clean;
    if voucher_id is not null then
      kind := 'voucher';
    end if;
  end if;
end;
$$;

-- A finished cycle's QR still works at the counter: follow it to
-- the customer's active copy of the same card.
create or replace function public.loyalty_current_enrollment_id(p_enrollment_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select e.id
      from public.loyalty_enrollments e
      where e.id = p_enrollment_id
        and e.status = 'active'
    ),
    (
      select nxt.id
      from public.loyalty_enrollments e
      join public.loyalty_enrollments nxt
        on nxt.card_id = e.card_id
       and nxt.customer_id = e.customer_id
       and nxt.status = 'active'
       and nxt.cycle > e.cycle
      where e.id = p_enrollment_id
      limit 1
    ),
    p_enrollment_id
  );
$$;

create or replace function public.loyalty_lock_enrollment(p_enrollment_id uuid)
returns void
language sql
volatile
set search_path = public
as $$
  select pg_advisory_xact_lock(hashtext('loyalty_enrollment'), hashtext(p_enrollment_id::text));
$$;

-- True for input that could be a guess: anything that is not a
-- prefixed kd:card: / kd:voucher: QR (typed short codes, bare
-- tokens, junk).
create or replace function public.loyalty_payload_is_guessable(p_payload text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select not (
    lower(left(btrim(coalesce(p_payload, '')), 8)) = 'kd:card:'
    or lower(left(btrim(coalesce(p_payload, '')), 11)) = 'kd:voucher:'
  );
$$;

-- Per-user counter throttle, 30 hits a minute. p_check: refuse when
-- the caller is already at the limit for this minute. p_count:
-- record one hit.
-- Callers only record hits on paths that return normally, so the
-- row survives (a raised error would roll it back).
create or replace function public.loyalty_throttle_hit(p_check boolean, p_count boolean)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  this_bucket timestamptz := date_trunc('minute', now());
  hits integer;
begin
  if uid is null then
    return;
  end if;

  if p_check then
    select h.n into hits
    from public.loyalty_lookup_hits h
    where h.user_id = uid
      and h.bucket = this_bucket;
    if coalesce(hits, 0) >= 30 then
      raise exception 'Too many attempts, wait a minute.';
    end if;
  end if;

  if p_count then
    insert into public.loyalty_lookup_hits as h (user_id, bucket, n)
    values (uid, this_bucket, 1)
    on conflict (user_id, bucket) do update set n = h.n + 1;

    -- Opportunistic purge: this user's old buckets always, everyone's
    -- now and then.
    delete from public.loyalty_lookup_hits
    where user_id = uid
      and bucket < this_bucket - interval '10 minutes';
    if random() < 0.02 then
      delete from public.loyalty_lookup_hits
      where bucket < now() - interval '1 hour';
    end if;
  end if;
end;
$$;

-- Non-undone 'stamp' stamps this customer got on this card (any
-- cycle) in the last 30 minutes: one visit.
create or replace function public.loyalty_visit_stamps(p_card_id uuid, p_customer_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(ev.delta), 0)::integer
  from public.loyalty_enrollments e
  join public.loyalty_stamp_events ev on ev.enrollment_id = e.id
  where e.card_id = p_card_id
    and e.customer_id = p_customer_id
    and ev.kind = 'stamp'
    and ev.created_at > now() - interval '30 minutes'
    and not exists (
      select 1 from public.loyalty_stamp_events u
      where u.undo_of = ev.id
    );
$$;

-- Applies a stamp change. Caller has already checked permission,
-- holds the enrollment lock, and checked 0 <= stamps + delta <= total.
-- Issues vouchers for every reward crossed upward and, when the
-- card fills, completes it and opens the next cycle if repeatable
-- and still live.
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
         and public.loyalty_card_state(card.enabled, card.cancelled_at, card.starts_at, card.ends_at) = 'live' then
        insert into public.loyalty_enrollments (card_id, customer_id, cycle, qr_token, short_code)
        values (card.id, enr.customer_id, enr.cycle + 1, 'pending-token-pending-token', 'KD-22222222')
        on conflict do nothing;
      end if;
    end if;
  end if;

  return event_id;
end;
$$;

-- One result shape for a stamp event, used by add (fresh and
-- replayed) and undo. Never includes voucher or QR tokens.
create or replace function public.loyalty_stamp_result(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  ev public.loyalty_stamp_events;
  enr public.loyalty_enrollments;
  card public.loyalty_cards;
  next_enr public.loyalty_enrollments;
  unlocked jsonb;
begin
  select * into ev from public.loyalty_stamp_events where id = p_event_id;
  if ev.id is null then
    return null;
  end if;
  select * into enr from public.loyalty_enrollments where id = ev.enrollment_id;
  select * into card from public.loyalty_cards where id = enr.card_id;

  select * into next_enr
  from public.loyalty_enrollments
  where card_id = enr.card_id
    and customer_id = enr.customer_id
    and cycle > enr.cycle
    and status = 'active'
  order by cycle
  limit 1;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'voucher_id', v.id,
        'at_stamp', v.at_stamp,
        'title', v.title_snapshot,
        'details', v.details_snapshot,
        'status', v.status,
        'expires_at', v.expires_at
      )
      order by v.at_stamp
    ),
    '[]'::jsonb
  )
  into unlocked
  from public.loyalty_vouchers v
  where v.issued_event_id = ev.id;

  return jsonb_build_object(
    'event_id', ev.id,
    'enrollment_id', enr.id,
    'card_id', card.id,
    'card_name', card.name,
    'customer_name', public.loyalty_customer_label(enr.customer_id),
    'cycle', enr.cycle,
    'delta', ev.delta,
    'stamps_before', ev.stamps_after - ev.delta,
    'stamps', ev.stamps_after,
    'current_stamps', enr.stamps,
    'total_stamps', card.total_stamps,
    'completed', enr.status = 'completed',
    'next_enrollment_id', next_enr.id,
    'unlocked', unlocked,
    'next_reward', case
      when enr.status = 'completed' and next_enr.id is not null
        then public.loyalty_next_reward_json(card.id, 0)
      else public.loyalty_next_reward_json(card.id, enr.stamps)
    end,
    'undo_until', ev.created_at + interval '2 minutes',
    'undone', exists (select 1 from public.loyalty_stamp_events u where u.undo_of = ev.id)
  );
end;
$$;

-- Best effort. A notification failure never blocks stamping.
create or replace function public.loyalty_notify_stamp_event(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ev public.loyalty_stamp_events;
  enr public.loyalty_enrollments;
  card public.loyalty_cards;
  shop_name text;
  v record;
begin
  begin
    select * into ev from public.loyalty_stamp_events where id = p_event_id;
    select * into enr from public.loyalty_enrollments where id = ev.enrollment_id;
    select * into card from public.loyalty_cards where id = enr.card_id;
    select s.name into shop_name from public.shops s where s.id = ev.shop_id;

    if ev.kind = 'stamp' then
      perform public.notify(
        enr.customer_id,
        'loyalty.stamped',
        'loyalty',
        '+' || ev.delta || case when ev.delta = 1 then ' stamp on ' else ' stamps on ' end || card.name,
        'You have ' || ev.stamps_after || ' of ' || card.total_stamps
          || coalesce(' after your visit to ' || shop_name, '') || '.',
        '/app/wallet',
        jsonb_build_object('enrollment_id', enr.id, 'card_id', card.id, 'event_id', ev.id, 'stamps', ev.stamps_after),
        'loyalty.stamped:' || enr.id || ':' || floor(extract(epoch from ev.created_at) / 600)::bigint
      );
    end if;

    for v in
      select id, title_snapshot, expires_at
      from public.loyalty_vouchers
      where issued_event_id = ev.id
        and status = 'issued'
    loop
      perform public.notify(
        enr.customer_id,
        'loyalty.reward_unlocked',
        'loyalty',
        'Reward unlocked: ' || v.title_snapshot,
        'Show the voucher in your wallet at the counter. Use it by '
          || to_char(v.expires_at at time zone 'Asia/Manila', 'Mon FMDD, YYYY') || '.',
        '/app/wallet',
        jsonb_build_object('enrollment_id', enr.id, 'card_id', card.id, 'voucher_id', v.id),
        'loyalty.reward:' || v.id
      );
    end loop;
  exception when others then
    raise warning 'loyalty_notify_stamp_event failed: %', sqlerrm;
  end;
end;
$$;

-- Owner may edit a card when they own at least one of its cafes
-- and either created it or own every cafe on it.
create or replace function public.loyalty_owner_can_edit(p_card_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and exists (
      select 1 from public.loyalty_card_shops cs
      where cs.card_id = p_card_id
        and public.is_shop_owner(cs.shop_id)
    )
    and (
      exists (
        select 1 from public.loyalty_cards c
        where c.id = p_card_id
          and c.created_by = auth.uid()
      )
      or not exists (
        select 1 from public.loyalty_card_shops cs
        where cs.card_id = p_card_id
          and not public.is_shop_owner(cs.shop_id)
      )
    );
$$;

-- Shared by the owner and admin save RPCs. The caller has already
-- authorised the request and decided:
--   p_shop_ids        cafes the card should have, among ...
--   p_controllable    ... the cafes this caller may add or remove
--                     (null = any cafe, admin)
--   p_owner_uid       when not null, background_key must sit under
--                     stamp-cards/<p_owner_uid>/ (or be unchanged)
--   p_allow_enabled   admin may set "enabled" from p_card
create or replace function public.loyalty_save_card_core(
  p_card jsonb,
  p_rewards jsonb,
  p_shop_ids uuid[],
  p_controllable uuid[],
  p_owner_uid uuid,
  p_allow_enabled boolean
)
returns public.loyalty_cards
language plpgsql
security definer
set search_path = public
as $$
declare
  v_card_id uuid;
  existing public.loyalty_cards;
  saved public.loyalty_cards;
  has_enrollments boolean := false;
  forced boolean := public.loyalty_force_enabled();
  v_name text;
  v_event text;
  v_terms text;
  v_background text;
  v_text_hex text;
  v_accent_hex text;
  v_scrim boolean;
  v_total integer;
  v_mode text;
  v_max integer;
  v_repeatable boolean;
  v_grace integer;
  v_starts timestamptz;
  v_ends timestamptz;
  v_enabled boolean;
  reward jsonb;
  r_stamp integer;
  r_title text;
  r_details text;
  reward_stamps integer[] := '{}';
  reward_titles text[] := '{}';
  reward_details text[] := '{}';
  current_stamps integer[];
  desired uuid[];
begin
  if p_card is null or jsonb_typeof(p_card) <> 'object' then
    raise exception 'Card details are missing.';
  end if;

  if nullif(p_card ->> 'id', '') is not null then
    begin
      v_card_id := (p_card ->> 'id')::uuid;
    exception when others then
      raise exception 'Card was not found';
    end;
    select * into existing from public.loyalty_cards where id = v_card_id for update;
    if existing.id is null then
      raise exception 'Card was not found';
    end if;
    has_enrollments := public.loyalty_card_has_enrollments(v_card_id);
  end if;

  -- Copy
  v_name := btrim(regexp_replace(coalesce(p_card ->> 'name', existing.name, ''), '\s+', ' ', 'g'));
  if char_length(v_name) < 2 or char_length(v_name) > 60 then
    raise exception 'Use a card name of 2 to 60 characters.';
  end if;
  v_event := case when p_card ? 'event_label' then p_card ->> 'event_label' else existing.event_label end;
  v_event := nullif(btrim(regexp_replace(coalesce(v_event, ''), '\s+', ' ', 'g')), '');
  if v_event is not null and char_length(v_event) > 80 then
    raise exception 'Keep the event under 80 characters.';
  end if;
  v_terms := case when p_card ? 'terms' then p_card ->> 'terms' else existing.terms end;
  v_terms := nullif(btrim(coalesce(v_terms, '')), '');
  if v_terms is not null and char_length(v_terms) > 500 then
    raise exception 'Keep the terms under 500 characters.';
  end if;

  -- Design
  v_background := case when p_card ? 'background_key' then p_card ->> 'background_key' else existing.background_key end;
  v_background := nullif(btrim(coalesce(v_background, '')), '');
  if v_background is not null then
    if not public.shop_media_key_ok(v_background)
       or v_background not like 'stamp-cards/%'
       or v_background like '%..%' then
      raise exception 'Card image key is invalid';
    end if;
    if p_owner_uid is not null
       and v_background is distinct from existing.background_key
       and v_background not like 'stamp-cards/' || p_owner_uid::text || '/%' then
      raise exception 'Card image key is invalid';
    end if;
  end if;
  v_text_hex := upper(btrim(coalesce(p_card ->> 'text_hex', existing.text_hex, '#FFFFFF')));
  v_accent_hex := upper(btrim(coalesce(p_card ->> 'accent_hex', existing.accent_hex, '#D9793B')));
  if v_text_hex !~ '^#[0-9A-F]{6}$' or v_accent_hex !~ '^#[0-9A-F]{6}$' then
    raise exception 'Use hex colors like #D9793B.';
  end if;

  -- Rules and window (casts can fail on junk input)
  begin
    v_scrim := coalesce((p_card ->> 'scrim')::boolean, existing.scrim, false);
    v_total := coalesce((p_card ->> 'total_stamps')::integer, existing.total_stamps, 10);
    v_mode := coalesce(p_card ->> 'reward_mode', existing.reward_mode, 'milestones');
    v_max := coalesce((p_card ->> 'max_stamps_per_visit')::integer, existing.max_stamps_per_visit, 3);
    v_repeatable := coalesce((p_card ->> 'repeatable')::boolean, existing.repeatable, true);
    v_grace := coalesce((p_card ->> 'voucher_grace_days')::integer, existing.voucher_grace_days, 14);
    v_starts := coalesce((p_card ->> 'starts_at')::timestamptz, existing.starts_at);
    v_ends := coalesce((p_card ->> 'ends_at')::timestamptz, existing.ends_at);
    v_enabled := case
      when p_allow_enabled and p_card ? 'enabled' then (p_card ->> 'enabled')::boolean
      else coalesce(existing.enabled, true)
    end;
  exception when others then
    raise exception 'Check the card rules and dates, then try again.';
  end;

  if v_total is null or v_total < 2 or v_total > 30 then
    raise exception 'Use 2 to 30 stamps.';
  end if;
  if v_mode not in ('milestones', 'completion') then
    raise exception 'Choose how rewards unlock.';
  end if;
  if v_max is null or v_max < 1 or v_max > 10 then
    raise exception 'Allow 1 to 10 stamps per visit.';
  end if;
  if v_grace is null or v_grace < 0 or v_grace > 90 then
    raise exception 'Keep vouchers valid for 0 to 90 days after the card ends.';
  end if;
  if v_starts is null or v_ends is null then
    raise exception 'Choose a start and end date.';
  end if;
  if v_ends <= v_starts then
    raise exception 'Choose an end date after the start date.';
  end if;
  if existing.id is null and v_ends <= now() then
    raise exception 'Choose an end date in the future.';
  end if;

  -- Rewards
  if p_rewards is null or jsonb_typeof(p_rewards) <> 'array' or jsonb_array_length(p_rewards) = 0 then
    raise exception 'Add at least one reward.';
  end if;
  if jsonb_array_length(p_rewards) > v_total then
    raise exception 'Add at most one reward per stamp.';
  end if;
  for reward in select value from jsonb_array_elements(p_rewards)
  loop
    begin
      r_stamp := (reward ->> 'at_stamp')::integer;
    exception when others then
      raise exception 'Each reward needs a stamp number.';
    end;
    r_title := btrim(regexp_replace(coalesce(reward ->> 'title', ''), '\s+', ' ', 'g'));
    r_details := nullif(btrim(coalesce(reward ->> 'details', '')), '');
    if r_stamp is null or r_stamp < 1 or r_stamp > v_total then
      raise exception 'Rewards must sit between stamp 1 and stamp %.', v_total;
    end if;
    if r_stamp = any (reward_stamps) then
      raise exception 'Only one reward per stamp number.';
    end if;
    if char_length(r_title) < 1 or char_length(r_title) > 60 then
      raise exception 'Give each reward a title under 60 characters.';
    end if;
    if r_details is not null and char_length(r_details) > 280 then
      raise exception 'Keep reward details under 280 characters.';
    end if;
    reward_stamps := reward_stamps || r_stamp;
    reward_titles := reward_titles || r_title;
    reward_details := reward_details || r_details;
  end loop;
  if v_mode = 'completion'
     and (cardinality(reward_stamps) <> 1 or reward_stamps[1] <> v_total) then
    raise exception 'A reward-when-full card has exactly one reward, on stamp %.', v_total;
  end if;

  -- Card row (lock rule trigger guards the frozen fields)
  if existing.id is null then
    insert into public.loyalty_cards (
      name, event_label, terms, background_key, text_hex, accent_hex, scrim,
      total_stamps, reward_mode, max_stamps_per_visit, repeatable, voucher_grace_days,
      starts_at, ends_at, enabled, created_by
    )
    values (
      v_name, v_event, v_terms, v_background, v_text_hex, v_accent_hex, v_scrim,
      v_total, v_mode, v_max, v_repeatable, v_grace,
      v_starts, v_ends, v_enabled, auth.uid()
    )
    returning * into saved;
  else
    update public.loyalty_cards
    set name = v_name,
        event_label = v_event,
        terms = v_terms,
        background_key = v_background,
        text_hex = v_text_hex,
        accent_hex = v_accent_hex,
        scrim = v_scrim,
        total_stamps = v_total,
        reward_mode = v_mode,
        max_stamps_per_visit = v_max,
        repeatable = v_repeatable,
        voucher_grace_days = v_grace,
        starts_at = v_starts,
        ends_at = v_ends,
        enabled = v_enabled,
        cancelled_at = case when p_allow_enabled and v_enabled then null else cancelled_at end
    where id = existing.id
    returning * into saved;
  end if;

  -- Rewards: positions frozen once anyone joined (wording stays editable)
  select coalesce(array_agg(at_stamp order by at_stamp), '{}')
    into current_stamps
  from public.loyalty_rewards
  where loyalty_rewards.card_id = saved.id;

  if has_enrollments and not forced then
    if current_stamps is distinct from (select array_agg(s order by s) from unnest(reward_stamps) as s) then
      raise exception 'Rewards are locked once customers join this card. You can still edit their wording.';
    end if;
    update public.loyalty_rewards r
    set title = x.title,
        details = x.details
    from unnest(reward_stamps, reward_titles, reward_details) as x (at_stamp, title, details)
    where r.card_id = saved.id
      and r.at_stamp = x.at_stamp;
  else
    delete from public.loyalty_rewards r
    where r.card_id = saved.id
      and r.at_stamp <> all (reward_stamps);
    insert into public.loyalty_rewards (card_id, at_stamp, title, details)
    select saved.id, x.at_stamp, x.title, x.details
    from unnest(reward_stamps, reward_titles, reward_details) as x (at_stamp, title, details)
    on conflict (card_id, at_stamp) do update
      set title = excluded.title,
          details = excluded.details;
  end if;

  -- Cafes
  select array(select distinct sid from unnest(coalesce(p_shop_ids, '{}'::uuid[])) as sid where sid is not null)
    into desired;

  if has_enrollments and not forced and exists (
    select 1
    from public.loyalty_card_shops cs
    where cs.card_id = saved.id
      and (p_controllable is null or cs.shop_id = any (p_controllable))
      and cs.shop_id <> all (desired)
  ) then
    raise exception 'Once customers join, you can add cafes but not remove them.';
  end if;

  delete from public.loyalty_card_shops cs
  where cs.card_id = saved.id
    and (p_controllable is null or cs.shop_id = any (p_controllable))
    and cs.shop_id <> all (desired);

  insert into public.loyalty_card_shops (card_id, shop_id)
  select saved.id, sid
  from unnest(desired) as sid
  where p_controllable is null or sid = any (p_controllable)
  on conflict do nothing;

  if not exists (select 1 from public.loyalty_card_shops cs where cs.card_id = saved.id) then
    raise exception 'Choose at least one cafe.';
  end if;

  return saved;
end;
$$;

-- --- Owner RPCs ---

-- p_card keys: id (omit for new), name, event_label, terms,
-- background_key, text_hex, accent_hex, scrim, total_stamps,
-- reward_mode, max_stamps_per_visit, repeatable,
-- voucher_grace_days, starts_at, ends_at.
-- p_rewards: [{ at_stamp, title, details }].
-- Cafes: p_all_cafes = true uses every approved cafe the caller
-- owns (resolved here); otherwise every id in p_shop_ids must be
-- an approved cafe the caller owns. Cafes on the card that the
-- caller does not own are left untouched.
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
  'Owner create/update of a stamp card. Server resolves p_all_cafes and filters p_shop_ids through ownership. Lock rule applies once customers join.';

create or replace function public.end_owner_loyalty_card(p_card_id uuid)
returns public.loyalty_cards
language plpgsql
security definer
set search_path = public
as $$
declare
  saved public.loyalty_cards;
begin
  if auth.uid() is null then
    raise exception 'Sign in to end a stamp card.';
  end if;
  if p_card_id is null or not public.loyalty_owner_can_edit(p_card_id) then
    raise exception 'Card was not found';
  end if;
  perform set_config('app.loyalty_rpc', 'on', true);

  update public.loyalty_cards
  set cancelled_at = coalesce(cancelled_at, now()),
      enabled = false,
      starts_at = case when starts_at > now() then now() - interval '1 second' else starts_at end,
      ends_at = least(ends_at, now())
  where id = p_card_id
  returning * into saved;

  return saved;
end;
$$;

comment on function public.end_owner_loyalty_card(uuid) is
  'Owner ends a card now. Customers keep issued vouchers until they expire.';

-- Cards on cafes the caller owns now (or their own drafts with no
-- cafes yet; see loyalty_card_is_mine) with stats.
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
      case public.loyalty_card_state(c.enabled, c.cancelled_at, c.starts_at, c.ends_at)
        when 'live' then 0 when 'scheduled' then 1 else 2 end as sort_state,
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

-- --- Customer RPCs ---

-- Idempotent: returns the active copy if the caller already has one
-- (and un-archives it).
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
     or public.loyalty_card_state(card.enabled, card.cancelled_at, card.starts_at, card.ends_at) <> 'live'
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

-- The caller's wallet. Archived copies are hidden unless asked for.
-- Voucher token / short_code are only returned while the voucher
-- can still be used.
create or replace function public.list_my_wallet(p_include_archived boolean default false)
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
    raise exception 'Sign in to open your wallet.';
  end if;

  select coalesce(jsonb_agg(item order by sort_active, sort_created desc), '[]'::jsonb)
    into result
  from (
    select
      case when e.status = 'active' then 0 else 1 end as sort_active,
      e.created_at as sort_created,
      jsonb_build_object(
        'enrollment', jsonb_build_object(
          'id', e.id,
          'card_id', e.card_id,
          'cycle', e.cycle,
          'stamps', e.stamps,
          'qr_token', e.qr_token,
          'short_code', e.short_code,
          'status', e.status,
          'created_at', e.created_at,
          'completed_at', e.completed_at,
          'archived_at', e.archived_at,
          'last_stamped_at', e.last_stamped_at
        ),
        'card', public.loyalty_card_json(c),
        'shops', coalesce((
          select jsonb_agg(
            jsonb_build_object('id', s.id, 'name', s.name, 'logo_object_key', s.logo_object_key)
            order by s.name
          )
          from public.loyalty_card_shops cs
          join public.shops s on s.id = cs.shop_id
          where cs.card_id = c.id
            and s.status = 'approved'
        ), '[]'::jsonb),
        'rewards', public.loyalty_rewards_json(c.id),
        'vouchers', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'id', v.id,
              'reward_id', v.reward_id,
              'at_stamp', v.at_stamp,
              'title', v.title_snapshot,
              'details', v.details_snapshot,
              'status', case
                when v.status = 'issued' and v.expires_at <= now() then 'expired'
                else v.status
              end,
              'token', case when v.status = 'issued' and v.expires_at > now() then v.token end,
              'short_code', case when v.status = 'issued' and v.expires_at > now() then v.short_code end,
              'issued_at', v.issued_at,
              'expires_at', v.expires_at,
              'redeemed_at', v.redeemed_at,
              'redeemed_shop_id', v.redeemed_shop_id,
              'redeemed_shop_name', rs.name
            )
            order by v.at_stamp
          )
          from public.loyalty_vouchers v
          left join public.shops rs on rs.id = v.redeemed_shop_id
          where v.enrollment_id = e.id
            and v.status <> 'void'
        ), '[]'::jsonb)
      ) as item
    from public.loyalty_enrollments e
    join public.loyalty_cards c on c.id = e.card_id
    where e.customer_id = uid
      and (coalesce(p_include_archived, false) or e.archived_at is null)
    order by e.created_at desc
    limit 200
  ) items;

  return result;
end;
$$;

create or replace function public.archive_wallet_card(
  p_enrollment_id uuid,
  p_archived boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  enr public.loyalty_enrollments;
begin
  if auth.uid() is null then
    raise exception 'Sign in to change your wallet.';
  end if;
  perform set_config('app.loyalty_rpc', 'on', true);

  update public.loyalty_enrollments
  set archived_at = case when coalesce(p_archived, true) then coalesce(archived_at, now()) else null end
  where id = p_enrollment_id
    and customer_id = auth.uid()
  returning * into enr;

  if enr.id is null then
    raise exception 'Card was not found';
  end if;

  return jsonb_build_object('enrollment_id', enr.id, 'archived_at', enr.archived_at);
end;
$$;

-- --- Counter RPCs (is_shop_staff on the chosen cafe) ---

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
    card_state := public.loyalty_card_state(card.enabled, card.cancelled_at, card.starts_at, card.ends_at);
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
  'Counter. Card or voucher on the caller''s cafe, or {kind: unknown, reason: not_found} for anything else (including other cafes'' codes). max_now = per-visit allowance left in the 30-minute window, capped by the room on the card. Throttled per user.';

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
  if public.loyalty_card_state(card.enabled, card.cancelled_at, card.starts_at, card.ends_at) <> 'live' then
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
  'Counter. p_token: kd:card:<token>, bare token, or short code. 1..min(max_per_visit left in the 30-minute window, remaining) stamps. Idempotent on p_idempotency_key. Returns {ok:false, reason:not_found} for unknown codes and other cafes'' cards. Issues vouchers for rewards crossed; opens the next cycle when full. Throttled per user.';

create or replace function public.undo_loyalty_stamps(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  ev public.loyalty_stamp_events;
  enr public.loyalty_enrollments;
  nxt public.loyalty_enrollments;
  voided integer := 0;
  undo_id uuid;
begin
  if uid is null then
    raise exception 'Sign in to use the counter.';
  end if;

  select * into ev from public.loyalty_stamp_events where id = p_event_id;
  if ev.id is null or ev.kind <> 'stamp' then
    raise exception 'Those stamps were not found.';
  end if;
  if ev.staff_id is distinct from uid then
    raise exception 'Only the person who added these stamps can undo them.';
  end if;
  if ev.created_at < now() - interval '2 minutes' then
    raise exception 'Undo is only open for 2 minutes. Ask the owner or an admin to fix it.';
  end if;
  if ev.shop_id is null or not public.is_shop_staff(ev.shop_id) then
    raise exception 'You are not on the counter for this cafe.';
  end if;
  perform set_config('app.loyalty_rpc', 'on', true);

  perform public.loyalty_lock_enrollment(ev.enrollment_id);

  if exists (select 1 from public.loyalty_stamp_events u where u.undo_of = ev.id) then
    raise exception 'These stamps were already undone.';
  end if;
  if exists (
    select 1 from public.loyalty_stamp_events later
    where later.enrollment_id = ev.enrollment_id
      and later.id <> ev.id
      and later.created_at >= ev.created_at
  ) then
    raise exception 'Newer stamps were added after these. Ask the owner or an admin to fix it.';
  end if;
  if exists (
    select 1 from public.loyalty_vouchers v
    where v.issued_event_id = ev.id
      and v.status = 'redeemed'
  ) then
    raise exception 'A reward from these stamps was already redeemed, so they can''t be undone.';
  end if;

  select * into enr from public.loyalty_enrollments where id = ev.enrollment_id for update;

  if enr.status = 'completed' then
    select * into nxt
    from public.loyalty_enrollments
    where card_id = enr.card_id
      and customer_id = enr.customer_id
      and cycle = enr.cycle + 1;
    if nxt.id is not null then
      perform public.loyalty_lock_enrollment(nxt.id);
      if nxt.stamps > 0
         or exists (select 1 from public.loyalty_stamp_events x where x.enrollment_id = nxt.id) then
        raise exception 'The customer already has stamps on their next card. Ask the owner or an admin to fix it.';
      end if;
      delete from public.loyalty_enrollments where id = nxt.id;
    end if;
    update public.loyalty_enrollments
    set status = 'active',
        completed_at = null
    where id = enr.id
    returning * into enr;
  elsif enr.status <> 'active' then
    raise exception 'This card can no longer be changed here.';
  end if;

  update public.loyalty_vouchers
  set status = 'void',
      voided_at = now(),
      voided_by = uid,
      void_reason = 'Stamps undone at the counter'
  where issued_event_id = ev.id
    and status = 'issued';
  get diagnostics voided = row_count;

  undo_id := public.loyalty_apply_delta(enr.id, -ev.delta, 'undo', ev.shop_id, null, null, ev.id);

  return public.loyalty_stamp_result(ev.id)
    || jsonb_build_object('undo_event_id', undo_id, 'voided_vouchers', voided);
end;
$$;

comment on function public.undo_loyalty_stamps(uuid) is
  'Counter. Same staff member, within 2 minutes, no newer stamps, and no voucher from that batch redeemed. Voids the batch''s vouchers and reopens a card that this batch completed.';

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
  );
end;
$$;

comment on function public.redeem_loyalty_voucher(text, uuid) is
  'Counter. Single atomic UPDATE under the enrollment lock; a voucher redeems once. Returns {ok:false, reason: not_found|own_voucher|redeemed|void|expired} instead of raising for voucher-state problems; another cafe''s voucher is not_found. Throttled per user.';

-- --- Privileges ---
revoke all on function public.loyalty_card_json(public.loyalty_cards) from public, anon, authenticated;
revoke all on function public.loyalty_rewards_json(uuid) from public, anon, authenticated;
revoke all on function public.loyalty_next_reward_json(uuid, integer) from public, anon, authenticated;
revoke all on function public.loyalty_resolve_payload(text) from public, anon, authenticated;
revoke all on function public.loyalty_current_enrollment_id(uuid) from public, anon, authenticated;
revoke all on function public.loyalty_lock_enrollment(uuid) from public, anon, authenticated;
revoke all on function public.loyalty_payload_is_guessable(text) from public, anon, authenticated;
revoke all on function public.loyalty_throttle_hit(boolean, boolean) from public, anon, authenticated;
revoke all on function public.loyalty_visit_stamps(uuid, uuid) from public, anon, authenticated;
revoke all on function public.loyalty_apply_delta(uuid, integer, text, uuid, uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.loyalty_stamp_result(uuid) from public, anon, authenticated;
revoke all on function public.loyalty_notify_stamp_event(uuid) from public, anon, authenticated;
revoke all on function public.loyalty_owner_can_edit(uuid) from public, anon, authenticated;
revoke all on function public.loyalty_save_card_core(jsonb, jsonb, uuid[], uuid[], uuid, boolean) from public, anon, authenticated;

revoke all on function public.save_owner_loyalty_card(jsonb, jsonb, uuid[], boolean) from public, anon;
revoke all on function public.end_owner_loyalty_card(uuid) from public, anon;
revoke all on function public.list_my_loyalty_cards() from public, anon;
revoke all on function public.join_loyalty_card(uuid) from public, anon;
revoke all on function public.list_my_wallet(boolean) from public, anon;
revoke all on function public.archive_wallet_card(uuid, boolean) from public, anon;
revoke all on function public.lookup_loyalty_qr(text, uuid) from public, anon;
revoke all on function public.add_loyalty_stamps(text, uuid, integer, uuid) from public, anon;
revoke all on function public.undo_loyalty_stamps(uuid) from public, anon;
revoke all on function public.redeem_loyalty_voucher(text, uuid) from public, anon;

grant execute on function public.save_owner_loyalty_card(jsonb, jsonb, uuid[], boolean) to authenticated;
grant execute on function public.end_owner_loyalty_card(uuid) to authenticated;
grant execute on function public.list_my_loyalty_cards() to authenticated;
grant execute on function public.join_loyalty_card(uuid) to authenticated;
grant execute on function public.list_my_wallet(boolean) to authenticated;
grant execute on function public.archive_wallet_card(uuid, boolean) to authenticated;
grant execute on function public.lookup_loyalty_qr(text, uuid) to authenticated;
grant execute on function public.add_loyalty_stamps(text, uuid, integer, uuid) to authenticated;
grant execute on function public.undo_loyalty_stamps(uuid) to authenticated;
grant execute on function public.redeem_loyalty_voucher(text, uuid) to authenticated;

notify pgrst, 'reload schema';
