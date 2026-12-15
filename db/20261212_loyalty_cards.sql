-- =========================================================
-- KapéDoko — Stamp cards (cafe loyalty): tables, triggers, RLS
-- =========================================================
-- Run AFTER 20261210_shop_is_chain.sql (needs is_admin,
-- is_shop_owner, admin_write_audit, shop_media_key_ok).
-- Then run, in order:
--   20261212_loyalty_notifications.sql
--   20261212_shop_staff.sql
--   20261213_loyalty_rpcs.sql
--   20261213_loyalty_rpcs_admin.sql
-- Safe to re-run. Additive only: new tables, functions,
-- triggers, and policies. No existing table or function is
-- changed.
--
-- Naming: "stamp" already means amenity marks in this schema,
-- so everything here lives under loyalty_*. Users see
-- "Stamp card".
--
-- Tables
--   loyalty_cards          one card design + rules (owner or admin)
--   loyalty_card_shops     cafes the card counts at (shared progress)
--   loyalty_rewards        rewards at stamp N
--   loyalty_enrollments    a customer's copy of a card, one per cycle
--   loyalty_stamp_events   append-only ledger of stamp changes
--   loyalty_vouchers       single-use reward vouchers
--
-- Reads
--   Live cards, their cafes and rewards: public (anon + auth),
--   like events_public_read, so cafe pages can show them.
--   Owners of a card's cafes read their cards (any state) and
--   the ledger. Customers read only their own enrollments and
--   vouchers. Staff never read customer rows directly; the
--   counter RPCs return only what the cashier needs.
--
-- Writes
--   All normal writes go through security definer RPCs
--   (20261213_loyalty_rpcs*.sql). Admins also get is_admin()
--   write policies for direct CRUD; direct admin writes are
--   audited by loyalty_admin_direct_audit().
--
-- Lock rule: once a card has an enrollment, total_stamps,
-- reward_mode, starts_at, and reward positions are frozen,
-- and ends_at may only move later (ending the card is the
-- exception). Admin RPCs can lift it with p_force.
-- =========================================================

-- pgcrypto lives in the extensions schema on Supabase. Functions
-- that need it add extensions to their search_path instead of
-- schema-qualifying, so a pgcrypto installed in public also works.
create extension if not exists pgcrypto with schema extensions;

-- --- Helpers ---

-- 128-bit (default) random token, base64url without padding.
-- 16 bytes -> 22 chars, 24 bytes -> 32 chars, 32 bytes -> 43 chars.
create or replace function public.loyalty_random_token(p_bytes integer default 16)
returns text
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
begin
  if p_bytes is null or p_bytes < 16 or p_bytes > 64 then
    raise exception 'Token size must be 16 to 64 bytes';
  end if;
  return translate(
    rtrim(replace(encode(gen_random_bytes(p_bytes), 'base64'), E'\n', ''), '='),
    '+/',
    '-_'
  );
end;
$$;

comment on function public.loyalty_random_token(integer) is
  'Internal. Random base64url token (no padding). 16 bytes = 128 bits.';

-- Human code like KD-7Q4M2XHB (8 characters, ~39.6 bits). Alphabet
-- drops 0/O, 1/I/L so it can be read aloud and typed. Unique across
-- enrollments and vouchers so one lookup box accepts either.
-- Rejection sampling: only bytes below 248 (= 8 * 31) are used, so
-- every character is equally likely (no modulo bias).
create or replace function public.loyalty_new_short_code()
returns text
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  code_len constant integer := 8;
  bytes bytea;
  b integer;
  body text;
  code text;
  i integer;
  attempt integer := 0;
begin
  loop
    body := '';
    while char_length(body) < code_len loop
      bytes := gen_random_bytes(16);
      for i in 0..15 loop
        b := get_byte(bytes, i);
        if b < 248 then
          body := body || substr(alphabet, (b % 31) + 1, 1);
          exit when char_length(body) = code_len;
        end if;
      end loop;
    end loop;
    code := 'KD-' || body;
    exit when not exists (select 1 from public.loyalty_enrollments where short_code = code)
      and not exists (select 1 from public.loyalty_vouchers where short_code = code);
    attempt := attempt + 1;
    if attempt >= 20 then
      raise exception 'Could not make a short code. Try again.';
    end if;
  end loop;
  return code;
end;
$$;

comment on function public.loyalty_new_short_code() is
  'Internal. Unambiguous KD-XXXXXXXX code (8 chars, unbiased), unique across loyalty_enrollments and loyalty_vouchers.';

-- Admin-only override for the lock rule. The GUC is set only by
-- admin RPCs after their is_admin() check; is_admin() is checked
-- again here so a stray setting can never unlock owner writes.
create or replace function public.loyalty_force_enabled()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(current_setting('app.loyalty_force', true), '') = 'on'
    and public.is_admin();
$$;

-- --- Tables ---
create table if not exists public.loyalty_cards (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references auth.users (id) on delete set null,
  name text not null,
  event_label text,
  terms text,
  background_key text,
  text_hex text not null default '#FFFFFF',
  accent_hex text not null default '#D9793B',
  scrim boolean not null default false,
  total_stamps integer not null default 10,
  reward_mode text not null default 'milestones',
  max_stamps_per_visit integer not null default 3,
  repeatable boolean not null default true,
  voucher_grace_days integer not null default 14,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  enabled boolean not null default true,
  cancelled_at timestamptz,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.loyalty_cards is
  'Stamp card design and rules. Status (live / scheduled / ended) is derived from enabled, cancelled_at, starts_at, ends_at.';

alter table public.loyalty_cards drop constraint if exists loyalty_cards_name_len;
alter table public.loyalty_cards add constraint loyalty_cards_name_len
  check (char_length(btrim(name)) between 2 and 60);

alter table public.loyalty_cards drop constraint if exists loyalty_cards_event_len;
alter table public.loyalty_cards add constraint loyalty_cards_event_len
  check (event_label is null or char_length(event_label) <= 80);

alter table public.loyalty_cards drop constraint if exists loyalty_cards_terms_len;
alter table public.loyalty_cards add constraint loyalty_cards_terms_len
  check (terms is null or char_length(terms) <= 500);

alter table public.loyalty_cards drop constraint if exists loyalty_cards_background_key;
alter table public.loyalty_cards add constraint loyalty_cards_background_key
  check (
    background_key is null
    or (
      background_key ~ '^[a-zA-Z0-9][a-zA-Z0-9/_.:-]*$'
      and background_key like 'stamp-cards/%'
      and background_key not like '%..%'
    )
  );

alter table public.loyalty_cards drop constraint if exists loyalty_cards_text_hex;
alter table public.loyalty_cards add constraint loyalty_cards_text_hex
  check (text_hex ~ '^#[0-9A-Fa-f]{6}$');

alter table public.loyalty_cards drop constraint if exists loyalty_cards_accent_hex;
alter table public.loyalty_cards add constraint loyalty_cards_accent_hex
  check (accent_hex ~ '^#[0-9A-Fa-f]{6}$');

alter table public.loyalty_cards drop constraint if exists loyalty_cards_total_stamps;
alter table public.loyalty_cards add constraint loyalty_cards_total_stamps
  check (total_stamps between 2 and 30);

alter table public.loyalty_cards drop constraint if exists loyalty_cards_reward_mode;
alter table public.loyalty_cards add constraint loyalty_cards_reward_mode
  check (reward_mode in ('milestones', 'completion'));

alter table public.loyalty_cards drop constraint if exists loyalty_cards_max_per_visit;
alter table public.loyalty_cards add constraint loyalty_cards_max_per_visit
  check (max_stamps_per_visit between 1 and 10);

alter table public.loyalty_cards drop constraint if exists loyalty_cards_grace_days;
alter table public.loyalty_cards add constraint loyalty_cards_grace_days
  check (voucher_grace_days between 0 and 90);

alter table public.loyalty_cards drop constraint if exists loyalty_cards_window;
alter table public.loyalty_cards add constraint loyalty_cards_window
  check (ends_at > starts_at);

create index if not exists loyalty_cards_window_idx
  on public.loyalty_cards (starts_at, ends_at)
  where cancelled_at is null and enabled;

create index if not exists loyalty_cards_created_by_idx
  on public.loyalty_cards (created_by);

create table if not exists public.loyalty_card_shops (
  card_id uuid not null references public.loyalty_cards (id) on delete cascade,
  shop_id uuid not null references public.shops (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (card_id, shop_id)
);

comment on table public.loyalty_card_shops is
  'Cafes a stamp card counts at. Stamps from any of them add to one shared card; rewards redeem at any of them.';

create index if not exists loyalty_card_shops_shop_idx on public.loyalty_card_shops (shop_id);

create table if not exists public.loyalty_rewards (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.loyalty_cards (id) on delete cascade,
  at_stamp integer not null,
  title text not null,
  details text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint loyalty_rewards_card_stamp_key unique (card_id, at_stamp)
);

comment on table public.loyalty_rewards is
  'Reward unlocked when a card reaches at_stamp. Completion cards have exactly one, at total_stamps.';

alter table public.loyalty_rewards drop constraint if exists loyalty_rewards_at_stamp;
alter table public.loyalty_rewards add constraint loyalty_rewards_at_stamp
  check (at_stamp between 1 and 30);

alter table public.loyalty_rewards drop constraint if exists loyalty_rewards_title_len;
alter table public.loyalty_rewards add constraint loyalty_rewards_title_len
  check (char_length(btrim(title)) between 1 and 60);

alter table public.loyalty_rewards drop constraint if exists loyalty_rewards_details_len;
alter table public.loyalty_rewards add constraint loyalty_rewards_details_len
  check (details is null or char_length(details) <= 280);

create table if not exists public.loyalty_enrollments (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.loyalty_cards (id) on delete cascade,
  customer_id uuid not null references auth.users (id) on delete cascade,
  cycle integer not null default 1,
  stamps integer not null default 0,
  qr_token text not null,
  short_code text not null,
  status text not null default 'active',
  last_stamped_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  archived_at timestamptz
);

comment on table public.loyalty_enrollments is
  'A customer''s copy of a stamp card. A repeatable card opens a new row (cycle + 1) when one fills up.';

alter table public.loyalty_enrollments drop constraint if exists loyalty_enrollments_status;
alter table public.loyalty_enrollments add constraint loyalty_enrollments_status
  check (status in ('active', 'completed', 'expired'));

alter table public.loyalty_enrollments drop constraint if exists loyalty_enrollments_cycle;
alter table public.loyalty_enrollments add constraint loyalty_enrollments_cycle
  check (cycle >= 1);

alter table public.loyalty_enrollments drop constraint if exists loyalty_enrollments_stamps;
alter table public.loyalty_enrollments add constraint loyalty_enrollments_stamps
  check (stamps between 0 and 30);

alter table public.loyalty_enrollments drop constraint if exists loyalty_enrollments_token_shape;
alter table public.loyalty_enrollments add constraint loyalty_enrollments_token_shape
  check (qr_token ~ '^[A-Za-z0-9_-]{22,64}$' and short_code ~ '^KD-[2-9A-HJKMNP-Z]{8}$');

create unique index if not exists loyalty_enrollments_qr_token_uidx
  on public.loyalty_enrollments (qr_token);

create unique index if not exists loyalty_enrollments_short_code_uidx
  on public.loyalty_enrollments (short_code);

create unique index if not exists loyalty_enrollments_one_active_uidx
  on public.loyalty_enrollments (card_id, customer_id)
  where status = 'active';

create unique index if not exists loyalty_enrollments_cycle_uidx
  on public.loyalty_enrollments (card_id, customer_id, cycle);

create index if not exists loyalty_enrollments_customer_idx
  on public.loyalty_enrollments (customer_id, created_at desc);

create index if not exists loyalty_enrollments_card_idx
  on public.loyalty_enrollments (card_id, status);

create table if not exists public.loyalty_stamp_events (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.loyalty_enrollments (id) on delete cascade,
  shop_id uuid references public.shops (id) on delete set null,
  staff_id uuid references auth.users (id) on delete set null,
  delta integer not null,
  kind text not null,
  stamps_after integer not null,
  idempotency_key uuid,
  undo_of uuid references public.loyalty_stamp_events (id) on delete cascade,
  note text,
  created_at timestamptz not null default now()
);

comment on table public.loyalty_stamp_events is
  'Append-only stamp ledger. Rows are never edited; undo and admin fixes add new rows.';

alter table public.loyalty_stamp_events drop constraint if exists loyalty_stamp_events_kind;
alter table public.loyalty_stamp_events add constraint loyalty_stamp_events_kind
  check (kind in ('stamp', 'undo', 'admin_adjust'));

alter table public.loyalty_stamp_events drop constraint if exists loyalty_stamp_events_delta;
alter table public.loyalty_stamp_events add constraint loyalty_stamp_events_delta
  check (
    delta <> 0
    and delta between -30 and 30
    and (kind <> 'stamp' or delta > 0)
    and (kind <> 'undo' or (delta < 0 and undo_of is not null))
  );

alter table public.loyalty_stamp_events drop constraint if exists loyalty_stamp_events_note_len;
alter table public.loyalty_stamp_events add constraint loyalty_stamp_events_note_len
  check (note is null or char_length(note) <= 280);

create unique index if not exists loyalty_stamp_events_idempotency_uidx
  on public.loyalty_stamp_events (idempotency_key)
  where idempotency_key is not null;

create unique index if not exists loyalty_stamp_events_one_undo_uidx
  on public.loyalty_stamp_events (undo_of)
  where undo_of is not null;

create index if not exists loyalty_stamp_events_enrollment_idx
  on public.loyalty_stamp_events (enrollment_id, created_at desc);

create index if not exists loyalty_stamp_events_shop_idx
  on public.loyalty_stamp_events (shop_id, created_at desc);

create table if not exists public.loyalty_vouchers (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.loyalty_enrollments (id) on delete cascade,
  reward_id uuid references public.loyalty_rewards (id) on delete set null,
  issued_event_id uuid references public.loyalty_stamp_events (id) on delete set null,
  at_stamp integer not null,
  title_snapshot text not null,
  details_snapshot text,
  token text not null,
  short_code text not null,
  status text not null default 'issued',
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  redeemed_at timestamptz,
  redeemed_by uuid references auth.users (id) on delete set null,
  redeemed_shop_id uuid references public.shops (id) on delete set null,
  voided_at timestamptz,
  voided_by uuid references auth.users (id) on delete set null,
  void_reason text
);

comment on table public.loyalty_vouchers is
  'Single-use reward vouchers. Redeem with one atomic UPDATE ... WHERE status = ''issued''.';

alter table public.loyalty_vouchers drop constraint if exists loyalty_vouchers_status;
alter table public.loyalty_vouchers add constraint loyalty_vouchers_status
  check (status in ('issued', 'redeemed', 'void'));

alter table public.loyalty_vouchers drop constraint if exists loyalty_vouchers_state_fields;
alter table public.loyalty_vouchers add constraint loyalty_vouchers_state_fields
  check (
    (status <> 'redeemed' or redeemed_at is not null)
    and (status <> 'void' or voided_at is not null)
  );

alter table public.loyalty_vouchers drop constraint if exists loyalty_vouchers_token_shape;
alter table public.loyalty_vouchers add constraint loyalty_vouchers_token_shape
  check (token ~ '^[A-Za-z0-9_-]{22,64}$' and short_code ~ '^KD-[2-9A-HJKMNP-Z]{8}$');

alter table public.loyalty_vouchers drop constraint if exists loyalty_vouchers_text_len;
alter table public.loyalty_vouchers add constraint loyalty_vouchers_text_len
  check (
    char_length(title_snapshot) between 1 and 60
    and (details_snapshot is null or char_length(details_snapshot) <= 280)
    and (void_reason is null or char_length(void_reason) <= 280)
  );

create unique index if not exists loyalty_vouchers_token_uidx on public.loyalty_vouchers (token);
create unique index if not exists loyalty_vouchers_short_code_uidx on public.loyalty_vouchers (short_code);

-- One live voucher per reward per enrollment (a cycle is its own
-- enrollment). Voided rows (undo) do not block a re-issue.
create unique index if not exists loyalty_vouchers_one_per_reward_uidx
  on public.loyalty_vouchers (enrollment_id, at_stamp)
  where status <> 'void';

create index if not exists loyalty_vouchers_enrollment_idx
  on public.loyalty_vouchers (enrollment_id, issued_at desc);

create index if not exists loyalty_vouchers_issued_event_idx
  on public.loyalty_vouchers (issued_event_id);

-- --- Derived state ---
create or replace function public.loyalty_card_state(
  p_enabled boolean,
  p_cancelled_at timestamptz,
  p_starts_at timestamptz,
  p_ends_at timestamptz
)
returns text
language sql
stable
as $$
  select case
    when p_cancelled_at is not null or not coalesce(p_enabled, false) then 'ended'
    when p_starts_at <= now() and p_ends_at > now() then 'live'
    when p_starts_at > now() then 'scheduled'
    else 'ended'
  end;
$$;

comment on function public.loyalty_card_state(boolean, timestamptz, timestamptz, timestamptz) is
  'live | scheduled | ended, derived the same way as events and badge awards.';

create or replace function public.loyalty_card_has_enrollments(p_card_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.loyalty_enrollments where card_id = p_card_id);
$$;

-- Policy helpers. Security definer so policies on loyalty_cards and
-- loyalty_card_shops never query each other under RLS (that would
-- recurse).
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
      and c.starts_at <= now()
      and c.ends_at > now()
  );
$$;

-- True when the caller currently owns (verified claim) any cafe on
-- the card. The creator also sees the card while it has no cafes at
-- all (a draft), but loses the card, its ledger and its stats once
-- they no longer own any of its cafes.
create or replace function public.loyalty_card_is_mine(p_card_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and (
      exists (
        select 1
        from public.loyalty_card_shops cs
        join public.shop_claims sc
          on sc.shop_id = cs.shop_id
         and sc.claimant_id = auth.uid()
         and sc.status = 'verified'
        where cs.card_id = p_card_id
      )
      or (
        exists (
          select 1 from public.loyalty_cards c
          where c.id = p_card_id
            and c.created_by = auth.uid()
        )
        and not exists (
          select 1 from public.loyalty_card_shops cs
          where cs.card_id = p_card_id
        )
      )
    );
$$;

-- Ledger policy helper: the enrollment's card is the caller's.
-- (A plain subquery would run under the customer-only RLS on
-- loyalty_enrollments and hide every row from owners.)
create or replace function public.loyalty_enrollment_card_is_mine(p_enrollment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.loyalty_enrollments e
    where e.id = p_enrollment_id
      and public.loyalty_card_is_mine(e.card_id)
  );
$$;

-- First name and last initial only, e.g. "Juan D.". Counter
-- screens never see a full name, email, or user id.
create or replace function public.loyalty_customer_label(p_user_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  raw text;
  parts text[];
  first_part text;
  last_part text;
begin
  select btrim(regexp_replace(coalesce(p.display_name, ''), '\s+', ' ', 'g'))
    into raw
  from public.profiles p
  where p.id = p_user_id;

  if raw is null or raw = '' or raw like '%@%' then
    return 'Customer';
  end if;

  parts := string_to_array(raw, ' ');
  first_part := left(parts[1], 24);
  if cardinality(parts) < 2 then
    return first_part;
  end if;
  last_part := parts[cardinality(parts)];
  return first_part || ' ' || upper(left(last_part, 1)) || '.';
end;
$$;

-- --- Card triggers ---
create or replace function public.loyalty_cards_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.name := btrim(regexp_replace(coalesce(new.name, ''), '\s+', ' ', 'g'));
  new.event_label := nullif(btrim(regexp_replace(coalesce(new.event_label, ''), '\s+', ' ', 'g')), '');
  new.terms := nullif(btrim(coalesce(new.terms, '')), '');
  new.background_key := nullif(btrim(coalesce(new.background_key, '')), '');
  new.text_hex := upper(btrim(coalesce(new.text_hex, '')));
  new.accent_hex := upper(btrim(coalesce(new.accent_hex, '')));

  if TG_OP = 'INSERT' then
    new.created_by := coalesce(new.created_by, auth.uid());
    new.created_at := coalesce(new.created_at, now());
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;

  if new.cancelled_at is not null then
    new.enabled := false;
  end if;

  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists loyalty_cards_before_write on public.loyalty_cards;
create trigger loyalty_cards_before_write
  before insert or update on public.loyalty_cards
  for each row execute procedure public.loyalty_cards_before_write();

-- Lock rule. Runs after the normalizer (trigger names sort: a < b).
create or replace function public.loyalty_cards_lock_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.loyalty_card_has_enrollments(old.id) or public.loyalty_force_enabled() then
    return new;
  end if;

  if new.total_stamps is distinct from old.total_stamps then
    raise exception 'Total stamps are locked once customers join this card.';
  end if;
  if new.reward_mode is distinct from old.reward_mode then
    raise exception 'The reward type is locked once customers join this card.';
  end if;
  if new.starts_at is distinct from old.starts_at then
    raise exception 'The start date is locked once customers join this card.';
  end if;
  -- Ending the card (cancelled_at set) may pull ends_at in;
  -- otherwise the end date can only move later.
  if new.ends_at < old.ends_at and new.cancelled_at is null then
    raise exception 'Once customers join, the end date can only move later.';
  end if;
  return new;
end;
$$;

drop trigger if exists loyalty_cards_lock_rules on public.loyalty_cards;
create trigger loyalty_cards_lock_rules
  before update on public.loyalty_cards
  for each row execute procedure public.loyalty_cards_lock_rules();

-- Reward rules, checked at commit so an RPC can rewrite the whole
-- reward set in one transaction:
--   * at least one reward, every at_stamp in 1..total_stamps
--   * completion mode: exactly one reward, at total_stamps
create or replace function public.loyalty_check_card_rewards(p_card_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  card public.loyalty_cards;
  reward_count integer;
  low_stamp integer;
  high_stamp integer;
begin
  select * into card from public.loyalty_cards where id = p_card_id;
  if card.id is null then
    return; -- card deleted in this transaction
  end if;

  select count(*), min(at_stamp), max(at_stamp)
    into reward_count, low_stamp, high_stamp
  from public.loyalty_rewards
  where card_id = p_card_id;

  if reward_count = 0 then
    raise exception 'Add at least one reward.';
  end if;
  if low_stamp < 1 or high_stamp > card.total_stamps then
    raise exception 'Rewards must sit between stamp 1 and stamp %.', card.total_stamps;
  end if;
  if card.reward_mode = 'completion'
     and (reward_count <> 1 or high_stamp <> card.total_stamps) then
    raise exception 'A reward-when-full card has exactly one reward, on stamp %.', card.total_stamps;
  end if;
end;
$$;

create or replace function public.loyalty_rewards_check_deferred()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_TABLE_NAME = 'loyalty_cards' then
    perform public.loyalty_check_card_rewards(new.id);
  elsif TG_OP = 'DELETE' then
    perform public.loyalty_check_card_rewards(old.card_id);
  else
    perform public.loyalty_check_card_rewards(new.card_id);
    if TG_OP = 'UPDATE' and new.card_id is distinct from old.card_id then
      perform public.loyalty_check_card_rewards(old.card_id);
    end if;
  end if;
  return null;
end;
$$;

drop trigger if exists loyalty_rewards_check_deferred on public.loyalty_rewards;
create constraint trigger loyalty_rewards_check_deferred
  after insert or update or delete on public.loyalty_rewards
  deferrable initially deferred
  for each row execute procedure public.loyalty_rewards_check_deferred();

drop trigger if exists loyalty_cards_rewards_check_deferred on public.loyalty_cards;
create constraint trigger loyalty_cards_rewards_check_deferred
  after insert or update on public.loyalty_cards
  deferrable initially deferred
  for each row execute procedure public.loyalty_rewards_check_deferred();

-- Reward positions are locked once anyone joins. Wording
-- (title, details) stays editable; vouchers keep a snapshot.
create or replace function public.loyalty_rewards_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  card_id_value uuid := case when TG_OP = 'DELETE' then old.card_id else new.card_id end;
begin
  if TG_OP <> 'DELETE' then
    new.title := btrim(regexp_replace(coalesce(new.title, ''), '\s+', ' ', 'g'));
    new.details := nullif(btrim(coalesce(new.details, '')), '');
    new.updated_at := now();
  end if;

  -- Card gone (cascade delete) or not yet used: nothing to lock.
  if not exists (select 1 from public.loyalty_cards where id = card_id_value)
     or public.loyalty_force_enabled() then
    return case when TG_OP = 'DELETE' then old else new end;
  end if;

  if TG_OP = 'INSERT' then
    if public.loyalty_card_has_enrollments(new.card_id) then
      raise exception 'Rewards are locked once customers join this card. You can still edit their wording.';
    end if;
  elsif TG_OP = 'DELETE' then
    if public.loyalty_card_has_enrollments(old.card_id) then
      raise exception 'Rewards are locked once customers join this card. You can still edit their wording.';
    end if;
    return old;
  else
    if (new.at_stamp is distinct from old.at_stamp or new.card_id is distinct from old.card_id)
       and (public.loyalty_card_has_enrollments(old.card_id)
            or public.loyalty_card_has_enrollments(new.card_id)) then
      raise exception 'Rewards are locked once customers join this card. You can still edit their wording.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists loyalty_rewards_before_write on public.loyalty_rewards;
create trigger loyalty_rewards_before_write
  before insert or update or delete on public.loyalty_rewards
  for each row execute procedure public.loyalty_rewards_before_write();

-- --- Enrollment and voucher triggers: server-made secrets ---
-- Tokens and short codes are always generated here, even for
-- admin direct inserts, and never change afterwards.
create or replace function public.loyalty_enrollments_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'INSERT' then
    new.qr_token := public.loyalty_random_token(16);
    new.short_code := public.loyalty_new_short_code();
    new.created_at := coalesce(new.created_at, now());
  else
    new.id := old.id;
    new.card_id := old.card_id;
    new.customer_id := old.customer_id;
    new.cycle := old.cycle;
    new.qr_token := old.qr_token;
    new.short_code := old.short_code;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists loyalty_enrollments_before_write on public.loyalty_enrollments;
create trigger loyalty_enrollments_before_write
  before insert or update on public.loyalty_enrollments
  for each row execute procedure public.loyalty_enrollments_before_write();

create or replace function public.loyalty_vouchers_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'INSERT' then
    new.token := public.loyalty_random_token(16);
    new.short_code := public.loyalty_new_short_code();
    new.issued_at := coalesce(new.issued_at, now());
  else
    new.id := old.id;
    new.enrollment_id := old.enrollment_id;
    new.at_stamp := old.at_stamp;
    new.title_snapshot := old.title_snapshot;
    new.details_snapshot := old.details_snapshot;
    new.token := old.token;
    new.short_code := old.short_code;
    new.issued_at := old.issued_at;
    -- issued_event_id / reward_id may only be cleared (FK set null).
    if new.issued_event_id is not null then
      new.issued_event_id := old.issued_event_id;
    end if;
    if new.reward_id is not null then
      new.reward_id := old.reward_id;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists loyalty_vouchers_before_write on public.loyalty_vouchers;
create trigger loyalty_vouchers_before_write
  before insert or update on public.loyalty_vouchers
  for each row execute procedure public.loyalty_vouchers_before_write();

-- Ledger is append-only. The only allowed UPDATE is a foreign key
-- clearing shop_id or staff_id (cafe or account deleted).
create or replace function public.loyalty_stamp_events_append_only()
returns trigger
language plpgsql
as $$
begin
  if new.id = old.id
     and new.enrollment_id = old.enrollment_id
     and new.delta = old.delta
     and new.kind = old.kind
     and new.stamps_after = old.stamps_after
     and new.idempotency_key is not distinct from old.idempotency_key
     and new.undo_of is not distinct from old.undo_of
     and new.note is not distinct from old.note
     and new.created_at = old.created_at
     and (new.shop_id is null or new.shop_id = old.shop_id)
     and (new.staff_id is null or new.staff_id = old.staff_id) then
    return new;
  end if;
  raise exception 'The stamp ledger is append-only.';
end;
$$;

drop trigger if exists loyalty_stamp_events_append_only on public.loyalty_stamp_events;
create trigger loyalty_stamp_events_append_only
  before update on public.loyalty_stamp_events
  for each row execute procedure public.loyalty_stamp_events_append_only();

-- --- Admin direct-write audit ---
-- RPCs set app.loyalty_rpc = on (transaction-local) and write their
-- own audit rows, so only direct table edits by an admin land here.
create or replace function public.loyalty_admin_direct_audit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  row_data jsonb := case when TG_OP = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  if coalesce(current_setting('app.loyalty_rpc', true), '') = 'on' then
    return null;
  end if;
  if not public.is_admin() then
    return null;
  end if;
  perform public.admin_write_audit(
    'loyalty.direct.' || lower(TG_OP),
    TG_TABLE_NAME,
    coalesce(row_data ->> 'id', row_data ->> 'card_id'),
    jsonb_build_object('row', row_data - 'qr_token' - 'token')
  );
  return null;
exception when others then
  raise warning 'loyalty_admin_direct_audit failed: %', sqlerrm;
  return null;
end;
$$;

drop trigger if exists loyalty_cards_admin_audit on public.loyalty_cards;
create trigger loyalty_cards_admin_audit
  after insert or update or delete on public.loyalty_cards
  for each row execute procedure public.loyalty_admin_direct_audit();

drop trigger if exists loyalty_card_shops_admin_audit on public.loyalty_card_shops;
create trigger loyalty_card_shops_admin_audit
  after insert or update or delete on public.loyalty_card_shops
  for each row execute procedure public.loyalty_admin_direct_audit();

drop trigger if exists loyalty_rewards_admin_audit on public.loyalty_rewards;
create trigger loyalty_rewards_admin_audit
  after insert or update or delete on public.loyalty_rewards
  for each row execute procedure public.loyalty_admin_direct_audit();

drop trigger if exists loyalty_enrollments_admin_audit on public.loyalty_enrollments;
create trigger loyalty_enrollments_admin_audit
  after insert or update or delete on public.loyalty_enrollments
  for each row execute procedure public.loyalty_admin_direct_audit();

drop trigger if exists loyalty_vouchers_admin_audit on public.loyalty_vouchers;
create trigger loyalty_vouchers_admin_audit
  after insert or update or delete on public.loyalty_vouchers
  for each row execute procedure public.loyalty_admin_direct_audit();

-- --- Counter lookup throttle ---
-- Per-user hits on the counter RPCs for typed short codes, bare
-- tokens and lookups that found nothing, in one-minute buckets.
-- Written only by security definer RPCs (loyalty_throttle_hit in
-- 20261213_loyalty_rpcs.sql); no API role can read or write it.
create table if not exists public.loyalty_lookup_hits (
  user_id uuid not null references auth.users (id) on delete cascade,
  bucket timestamptz not null,
  n integer not null default 0,
  primary key (user_id, bucket)
);

comment on table public.loyalty_lookup_hits is
  'Counter throttle: short-code / failed lookups per user per minute. Internal; purged after an hour.';

create index if not exists loyalty_lookup_hits_bucket_idx
  on public.loyalty_lookup_hits (bucket);

-- --- RLS ---
alter table public.loyalty_cards enable row level security;
alter table public.loyalty_card_shops enable row level security;
alter table public.loyalty_rewards enable row level security;
alter table public.loyalty_enrollments enable row level security;
alter table public.loyalty_stamp_events enable row level security;
alter table public.loyalty_vouchers enable row level security;
alter table public.loyalty_lookup_hits enable row level security;

-- Cards: public reads live cards; owners read cards on their cafes
-- (any state) and cards they created; admins read and write all.
drop policy if exists loyalty_cards_public_read on public.loyalty_cards;
create policy loyalty_cards_public_read
  on public.loyalty_cards
  for select
  to anon, authenticated
  using (
    enabled
    and cancelled_at is null
    and starts_at <= now()
    and ends_at > now()
  );

drop policy if exists loyalty_cards_owner_read on public.loyalty_cards;
create policy loyalty_cards_owner_read
  on public.loyalty_cards
  for select
  to authenticated
  using (public.loyalty_card_is_mine(id));

drop policy if exists loyalty_cards_admin_read on public.loyalty_cards;
create policy loyalty_cards_admin_read
  on public.loyalty_cards
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists loyalty_cards_admin_write on public.loyalty_cards;
create policy loyalty_cards_admin_write
  on public.loyalty_cards
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Card cafes: public sees approved cafes on live cards.
drop policy if exists loyalty_card_shops_public_read on public.loyalty_card_shops;
create policy loyalty_card_shops_public_read
  on public.loyalty_card_shops
  for select
  to anon, authenticated
  using (
    public.loyalty_card_is_live(card_id)
    and exists (
      select 1 from public.shops s
      where s.id = shop_id
        and s.status = 'approved'
    )
  );

drop policy if exists loyalty_card_shops_owner_read on public.loyalty_card_shops;
create policy loyalty_card_shops_owner_read
  on public.loyalty_card_shops
  for select
  to authenticated
  using (public.loyalty_card_is_mine(card_id));

drop policy if exists loyalty_card_shops_admin_read on public.loyalty_card_shops;
create policy loyalty_card_shops_admin_read
  on public.loyalty_card_shops
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists loyalty_card_shops_admin_write on public.loyalty_card_shops;
create policy loyalty_card_shops_admin_write
  on public.loyalty_card_shops
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Rewards: public on live cards, owners on their cards, admins.
drop policy if exists loyalty_rewards_read on public.loyalty_rewards;
drop policy if exists loyalty_rewards_public_read on public.loyalty_rewards;
create policy loyalty_rewards_public_read
  on public.loyalty_rewards
  for select
  to anon, authenticated
  using (public.loyalty_card_is_live(card_id));

drop policy if exists loyalty_rewards_owner_read on public.loyalty_rewards;
create policy loyalty_rewards_owner_read
  on public.loyalty_rewards
  for select
  to authenticated
  using (public.loyalty_card_is_mine(card_id));

drop policy if exists loyalty_rewards_admin_read on public.loyalty_rewards;
create policy loyalty_rewards_admin_read
  on public.loyalty_rewards
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists loyalty_rewards_admin_write on public.loyalty_rewards;
create policy loyalty_rewards_admin_write
  on public.loyalty_rewards
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Enrollments: own rows, admins. Staff use counter RPCs only.
drop policy if exists loyalty_enrollments_own_read on public.loyalty_enrollments;
create policy loyalty_enrollments_own_read
  on public.loyalty_enrollments
  for select
  to authenticated
  using (customer_id = (select auth.uid()));

drop policy if exists loyalty_enrollments_admin_read on public.loyalty_enrollments;
create policy loyalty_enrollments_admin_read
  on public.loyalty_enrollments
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists loyalty_enrollments_admin_write on public.loyalty_enrollments;
create policy loyalty_enrollments_admin_write
  on public.loyalty_enrollments
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Vouchers: own rows (through the enrollment), admins.
drop policy if exists loyalty_vouchers_own_read on public.loyalty_vouchers;
create policy loyalty_vouchers_own_read
  on public.loyalty_vouchers
  for select
  to authenticated
  using (
    exists (
      select 1 from public.loyalty_enrollments e
      where e.id = enrollment_id
        and e.customer_id = (select auth.uid())
    )
  );

drop policy if exists loyalty_vouchers_admin_read on public.loyalty_vouchers;
create policy loyalty_vouchers_admin_read
  on public.loyalty_vouchers
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists loyalty_vouchers_admin_write on public.loyalty_vouchers;
create policy loyalty_vouchers_admin_write
  on public.loyalty_vouchers
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Ledger: owners of any cafe on the card, admins. No direct writes
-- for anyone (admin fixes go through admin_adjust_stamps).
drop policy if exists loyalty_stamp_events_owner_read on public.loyalty_stamp_events;
create policy loyalty_stamp_events_owner_read
  on public.loyalty_stamp_events
  for select
  to authenticated
  using (public.loyalty_enrollment_card_is_mine(enrollment_id));

drop policy if exists loyalty_stamp_events_admin_read on public.loyalty_stamp_events;
create policy loyalty_stamp_events_admin_read
  on public.loyalty_stamp_events
  for select
  to authenticated
  using (public.is_admin());

-- --- Privileges ---
-- Supabase grants new tables to anon/authenticated by default.
-- Strip that, then grant exactly what the policies above expect.
revoke all on public.loyalty_cards from public, anon, authenticated;
revoke all on public.loyalty_card_shops from public, anon, authenticated;
revoke all on public.loyalty_rewards from public, anon, authenticated;
revoke all on public.loyalty_enrollments from public, anon, authenticated;
revoke all on public.loyalty_stamp_events from public, anon, authenticated;
revoke all on public.loyalty_vouchers from public, anon, authenticated;
revoke all on public.loyalty_lookup_hits from public, anon, authenticated;

-- Column list, not the whole table: created_by / updated_by (user
-- ids) stay private. Owner and admin RPCs that need them run as
-- security definer.
grant select (
  id, name, event_label, terms, background_key, text_hex, accent_hex, scrim,
  total_stamps, reward_mode, max_stamps_per_visit, repeatable, voucher_grace_days,
  starts_at, ends_at, enabled, cancelled_at, created_at, updated_at
) on public.loyalty_cards to anon, authenticated;
grant select on public.loyalty_card_shops to anon, authenticated;
grant select on public.loyalty_rewards to anon, authenticated;
grant select on public.loyalty_enrollments to authenticated;
grant select on public.loyalty_stamp_events to authenticated;
grant select on public.loyalty_vouchers to authenticated;

-- Admin direct CRUD (RLS limits these to is_admin()).
grant insert, update, delete on public.loyalty_cards to authenticated;
grant insert, update, delete on public.loyalty_card_shops to authenticated;
grant insert, update, delete on public.loyalty_rewards to authenticated;
grant insert, update, delete on public.loyalty_enrollments to authenticated;
grant insert, update, delete on public.loyalty_vouchers to authenticated;

revoke all on function public.loyalty_random_token(integer) from public, anon, authenticated;
revoke all on function public.loyalty_new_short_code() from public, anon, authenticated;
revoke all on function public.loyalty_force_enabled() from public, anon, authenticated;
revoke all on function public.loyalty_card_has_enrollments(uuid) from public, anon, authenticated;
revoke all on function public.loyalty_customer_label(uuid) from public, anon, authenticated;
revoke all on function public.loyalty_check_card_rewards(uuid) from public, anon, authenticated;
revoke all on function public.loyalty_cards_before_write() from public, anon, authenticated;
revoke all on function public.loyalty_cards_lock_rules() from public, anon, authenticated;
revoke all on function public.loyalty_rewards_check_deferred() from public, anon, authenticated;
revoke all on function public.loyalty_rewards_before_write() from public, anon, authenticated;
revoke all on function public.loyalty_enrollments_before_write() from public, anon, authenticated;
revoke all on function public.loyalty_vouchers_before_write() from public, anon, authenticated;
revoke all on function public.loyalty_stamp_events_append_only() from public, anon, authenticated;
revoke all on function public.loyalty_admin_direct_audit() from public, anon, authenticated;

-- Booleans about a card id; used by policies for anon and users.
revoke all on function public.loyalty_card_is_live(uuid) from public;
revoke all on function public.loyalty_card_is_mine(uuid) from public, anon;
grant execute on function public.loyalty_card_is_live(uuid) to anon, authenticated;
grant execute on function public.loyalty_card_is_mine(uuid) to authenticated;
revoke all on function public.loyalty_enrollment_card_is_mine(uuid) from public, anon;
grant execute on function public.loyalty_enrollment_card_is_mine(uuid) to authenticated;

-- Pure helper, no data access.
grant execute on function public.loyalty_card_state(boolean, timestamptz, timestamptz, timestamptz) to anon, authenticated;

notify pgrst, 'reload schema';
