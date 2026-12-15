-- =========================================================
-- KapéDoko — Plans, limits, Pioneer and downgrade checks
-- =========================================================
-- Ticket #88 (plan task T1.9, docs/plans/freemium-alignment.md
-- section 8). Proves the plan gates and Pioneer rules hold before
-- owners are invited.
--
--   *** RUN ON STAGING ONLY. NEVER RUN ON PRODUCTION. ***
--
-- Run AFTER db/20261215 .. db/20261219 (and everything before them).
-- Paste the whole file into the Supabase SQL editor on STAGING and
-- run it once. It is rerunnable: every write lives in ONE transaction
-- that ends with ROLLBACK, so nothing is kept.
--
-- How it stays safe
--   * Starts with BEGIN and ends with ROLLBACK. Test users, cafes,
--     subscriptions, cards, traffic rows, notifications and audit rows
--     are created with random ids inside that transaction only.
--   * The only things that outlive the rollback are sequence
--     counters (harmless gaps). Nothing is sent outside the database.
--   * Needs the `postgres` role (the SQL editor default). It creates
--     auth.users rows (profile trigger included) and briefly disables
--     the profiles_before_update trigger to make a test admin; that
--     is also rolled back.
--   * Roles are impersonated with `set local role` plus
--     `request.jwt.claims`, like PostgREST does.
--   * If something fails half way, run ROLLBACK; before anything else.
--
-- How to read the result
--   The last statement raises ONE exception on purpose (that is what
--   guarantees the rollback even if the editor stops after an error).
--   Its message is "plans_entitlements: N PASS, M FAIL", its detail
--   lists every case as "PASS|FAIL  label". In psql the same lines are
--   also printed as NOTICEs while the script runs. Zero FAIL = good.
--   If the editor says the transaction is aborted, run ROLLBACK;.
--
-- Who is exercised
--   anon, Starter owner, Pro owner, Chain owner, cashier staff, admin
--   and an unrelated signed-in user.
--
-- NOT covered here (needs two real sessions): the Pioneer race.
-- See "MANUAL TEST: two admins race for the last Pioneer slot"
-- at the bottom of this file.
-- =========================================================

begin;
set local statement_timeout = '120s';
set local client_min_messages = notice;

-- ---------------------------------------------------------
-- Harness (temp objects, gone at ROLLBACK)
-- ---------------------------------------------------------
create temp table pe_res (
  n bigint generated always as identity,
  label text not null,
  ok boolean not null,
  detail text
);
grant all on pe_res to anon, authenticated, service_role;

create temp table pe_ids (k text primary key, v uuid not null);
grant select on pe_ids to anon, authenticated, service_role;

create temp table pe_seq (n integer not null);
insert into pe_seq values (0);

create temp table pe_inv (n int, tok text);
grant all on pe_inv to anon, authenticated, service_role;

create function pg_temp.pe_id(p_k text) returns uuid
language sql stable as $$ select v from pe_ids where k = p_k $$;

-- Impersonate a user (null = anon / signed out) for the claims only;
-- pair with `set local role authenticated|anon`.
create function pg_temp.pe_as(p_uid uuid) returns void
language plpgsql as $$
begin
  perform set_config(
    'request.jwt.claims',
    case when p_uid is null
      then json_build_object('role', 'anon')::text
      else json_build_object('sub', p_uid, 'role', 'authenticated')::text
    end,
    true
  );
end $$;

create function pg_temp.pe_note(p_label text, p_ok boolean, p_detail text) returns void
language plpgsql as $$
begin
  insert into pe_res (label, ok, detail) values (p_label, coalesce(p_ok, false), p_detail);
  raise notice '% %', case when coalesce(p_ok, false) then 'PASS' else 'FAIL' end,
    p_label || case when coalesce(p_ok, false) or p_detail is null then '' else '  -> ' || p_detail end;
end $$;

create function pg_temp.pe_ok(p_label text, p_sql text) returns void
language plpgsql as $$
begin
  execute p_sql;
  perform pg_temp.pe_note(p_label, true, null);
exception when others then
  perform pg_temp.pe_note(p_label, false, 'unexpected error: ' || sqlerrm);
end $$;

create function pg_temp.pe_err(p_label text, p_sql text, p_pattern text) returns void
language plpgsql as $$
begin
  execute p_sql;
  perform pg_temp.pe_note(p_label, false, 'expected an error matching /' || p_pattern || '/ but it succeeded');
exception when others then
  perform pg_temp.pe_note(p_label, sqlerrm ~* p_pattern, sqlerrm || ' (wanted /' || p_pattern || '/)');
end $$;

create function pg_temp.pe_chk(p_label text, p_cond boolean, p_detail text default null) returns void
language plpgsql as $$
begin
  perform pg_temp.pe_note(p_label, p_cond, coalesce(p_detail, 'condition was ' || coalesce(p_cond::text, 'null')));
end $$;

-- Today in Manila, as the analytics gates see it.
create function pg_temp.pe_today() returns date
language sql stable as $$ select timezone('Asia/Manila', now())::date $$;

-- ---------------------------------------------------------
-- Fixture builders (run as postgres, no claims)
-- ---------------------------------------------------------
create function pg_temp.pe_user(p_k text) returns uuid
language plpgsql as $$
declare u uuid := gen_random_uuid();
begin
  perform set_config('request.jwt.claims', '', true);
  insert into auth.users (id, email, raw_user_meta_data)
  values (u, 'pe_' || p_k || '_' || substr(u::text, 1, 8) || '@plans-entitlements.invalid',
          jsonb_build_object('full_name', 'PE ' || p_k));
  insert into pe_ids values (p_k, u);
  return u;
end $$;

-- Approved cafe with a verified claim for p_owner_k (null = no owner).
create function pg_temp.pe_shop(p_k text, p_owner_k text) returns uuid
language plpgsql as $$
declare
  sid uuid := gen_random_uuid();
  seq integer;
  allday jsonb := '{"mon":{"kind":"all_day"},"tue":{"kind":"all_day"},"wed":{"kind":"all_day"},"thu":{"kind":"all_day"},"fri":{"kind":"all_day"},"sat":{"kind":"all_day"},"sun":{"kind":"all_day"}}';
begin
  perform set_config('request.jwt.claims', '', true);
  update pe_seq set n = n + 1 returning n into seq;
  insert into public.shops (id, name, address, latitude, longitude, hours)
  values (sid, 'PE Cafe ' || p_k, seq || ' Plans Test Road, Marikina',
          14.60 + seq * 0.0007, 121.05 + seq * 0.0007, allday);
  update public.shops set status = 'approved' where id = sid;
  insert into pe_ids values (p_k, sid);
  if p_owner_k is not null then
    insert into public.shop_claims (shop_id, claimant_id, status, evidence_note, contact_email)
    values (sid, pg_temp.pe_id(p_owner_k), 'verified', 'I own this cafe (plans verify script).', 'pe@plans-entitlements.invalid');
  end if;
  return sid;
end $$;

-- Subscription for an owner over the given cafe keys. p_starts is how
-- long ago it began; p_ends / p_grace are offsets from now (negative =
-- in the past; null = none).
create function pg_temp.pe_sub(p_k text, p_owner_k text, p_tier text, p_shop_ks text[],
                               p_source text default 'comp',
                               p_starts interval default interval '60 days',
                               p_ends interval default null, p_grace interval default null)
returns uuid language plpgsql as $$
declare sid uuid := gen_random_uuid();
begin
  insert into public.owner_subscriptions (id, owner_id, tier, source, starts_at, ends_at, grace_until)
  values (sid, pg_temp.pe_id(p_owner_k), p_tier, p_source, now() - p_starts,
          case when p_ends is null then null else now() + p_ends end,
          case when p_grace is null then null else now() + p_grace end);
  insert into public.owner_subscription_shops (subscription_id, shop_id)
  select sid, pg_temp.pe_id(k) from unnest(p_shop_ks) k;
  insert into pe_ids values (p_k, sid);
  return sid;
end $$;

create function pg_temp.pe_keys(p_owner uuid, p_from int, p_to int) returns text[]
language sql as $$
  select array_agg('shop-photos/' || p_owner || '/p' || g || '.jpg' order by g) from generate_series(p_from, p_to) g;
$$;

create function pg_temp.pe_gallery(p_shop uuid, p_keys text[]) returns void
language sql as $$
  select null::void from (select public.update_owner_shop(
    p_shop, s.name, s.address, s.latitude, s.longitude, s.hours, null, null, p_keys, null, 120)
    from public.shops s where s.id = p_shop) x;
$$;

create function pg_temp.pe_card(p_name text, p_accent text default '#D9793B', p_bg text default null,
                                p_id uuid default null) returns jsonb
language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('id', p_id, 'name', p_name, 'text_hex', '#FFFFFF', 'accent_hex', p_accent,
    'scrim', false, 'total_stamps', 10, 'reward_mode', 'milestones', 'max_stamps_per_visit', 3,
    'repeatable', true, 'voucher_grace_days', 14, 'starts_at', now(), 'ends_at', now() + interval '30 days'))
  || jsonb_build_object('background_key', p_bg);
$$;

create function pg_temp.pe_rewards() returns jsonb
language sql as $$ select '[{"at_stamp":10,"title":"Free coffee"}]'::jsonb $$;

-- Latest card of that name by that owner (security definer: created_by
-- is not readable by API roles).
create function pg_temp.pe_card_id(p_name text, p_owner uuid) returns uuid
language sql security definer as $$
  select id from public.loyalty_cards where name = p_name and created_by = p_owner order by created_at desc limit 1
$$;

-- A card straight into the table (as postgres), for the downgrade cases.
create function pg_temp.pe_mk_card(p_k text, p_shop uuid, p_age interval, p_creator uuid) returns uuid
language plpgsql as $$
declare cid uuid := gen_random_uuid();
begin
  insert into public.loyalty_cards (id, name, total_stamps, reward_mode, max_stamps_per_visit, starts_at, ends_at, created_at, created_by)
  values (cid, 'PE ' || p_k, 5, 'milestones', 3, now() - interval '90 days', now() + interval '300 days', now() - p_age, p_creator);
  insert into public.loyalty_rewards (card_id, at_stamp, title) values (cid, 2, 'Free cookie'), (cid, 5, 'Free coffee');
  insert into public.loyalty_card_shops (card_id, shop_id) values (cid, p_shop);
  insert into pe_ids values (p_k, cid);
  return cid;
end $$;

-- Fill every remaining Pioneer slot with throwaway Pioneers, enrolled
-- the way the admin desk does (admin claims, security definer RPC).
create function pg_temp.pe_fill_pioneers() returns text
language plpgsql as $$
declare
  c record;
  made integer := 0;
begin
  select * into c from public.pioneer_slot_counts();
  if c.slots_remaining > 200 then
    return 'too many free slots (' || c.slots_remaining || ') to fill in a test';
  end if;
  while made < c.slots_remaining loop
    made := made + 1;
    perform set_config('request.jwt.claims', '', true);
    perform pg_temp.pe_user('fill_o' || made);
    perform pg_temp.pe_shop('fill_s' || made, 'fill_o' || made);
    perform pg_temp.pe_as(pg_temp.pe_id('admin'));
    perform public.admin_enroll_pioneer(pg_temp.pe_id('fill_s' || made));
  end loop;
  perform set_config('request.jwt.claims', '', true);
  return 'filled ' || made || ' of ' || c.slots_total || ' slots (' || c.slots_used || ' were already taken)';
end $$;

-- ---------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------
select set_config('request.jwt.claims', '', true);

-- Test admin: the profiles trigger would undo a role change made
-- without an admin session, so it is switched off (rolled back too).
alter table public.profiles disable trigger profiles_before_update;
select pg_temp.pe_user('admin');
update public.profiles set role = 'admin' where id = pg_temp.pe_id('admin');
alter table public.profiles enable trigger profiles_before_update;

select pg_temp.pe_user(k) from unnest(array[
  'ost', 'opro', 'ochain', 'onew', 'oexp', 'odg1', 'odg2', 'opi', 'ocard',
  'b1', 'b2', 'b3', 'rando', 'cust', 'cust2']) k;

-- Starter owner: two cafes, no subscription.
select pg_temp.pe_shop('s1', 'ost');
select pg_temp.pe_shop('s2', 'ost');
-- Pro owner: two cafes under one Pro subscription.
select pg_temp.pe_shop('p1', 'opro');
select pg_temp.pe_shop('p2', 'opro');
select pg_temp.pe_sub('sub_pro', 'opro', 'pro', array['p1', 'p2']);
-- Chain owner: two cafes under one Chain subscription.
select pg_temp.pe_shop('c1', 'ochain');
select pg_temp.pe_shop('c2', 'ochain');
select pg_temp.pe_sub('sub_chain', 'ochain', 'chain', array['c1', 'c2']);

-- Traffic: one event per cafe per day for 100 days (test cafes only).
insert into public.shop_traffic_events (shop_id, kind, surface, created_at)
select pg_temp.pe_id(k), 'detail_view', 'search', now() - (d || ' days')::interval
from unnest(array['s1', 's2', 'p1', 'p2', 'c1', 'c2']) k, generate_series(0, 99) d;

-- =========================================================
-- A. ANALYTICS
-- =========================================================
set local role authenticated;
select pg_temp.pe_as(pg_temp.pe_id('ost'));
select pg_temp.pe_ok('A01 Starter: 30-day rollup for own cafe',
  format($$select * from shop_traffic_rollup(%L::date, %L::date, array[%L]::uuid[], 'day')$$,
    pg_temp.pe_today() - 29, pg_temp.pe_today(), pg_temp.pe_id('s1')));
select pg_temp.pe_chk('A02 Starter: 30-day rollup returns 30 days',
  (select count(*) from shop_traffic_rollup(pg_temp.pe_today() - 29, pg_temp.pe_today(), array[pg_temp.pe_id('s1')], 'day')) = 30);
select pg_temp.pe_err('A03 Starter: 90-day rollup refused',
  format($$select * from shop_traffic_rollup(%L::date, %L::date, null, 'day')$$, pg_temp.pe_today() - 89, pg_temp.pe_today()),
  'basic analytics');
select pg_temp.pe_err('A04 Starter: 60-day window refused',
  format($$select * from shop_traffic_rollup(%L::date, %L::date, array[%L]::uuid[], 'day')$$,
    pg_temp.pe_today() - 59, pg_temp.pe_today(), pg_temp.pe_id('s1')), 'basic analytics');
select pg_temp.pe_err('A05 Starter: an old 7-day window refused',
  format($$select * from shop_traffic_rollup(%L::date, %L::date, null, 'day')$$,
    pg_temp.pe_today() - 60, pg_temp.pe_today() - 54), 'basic analytics');
select pg_temp.pe_err('A06 Starter: hourly refused',
  format($$select * from shop_traffic_hourly(%L::date, %L::date, null)$$, pg_temp.pe_today() - 6, pg_temp.pe_today()),
  'basic analytics');
select pg_temp.pe_err('A07 Starter: benchmark refused',
  format($$select * from shop_traffic_benchmark(%L, %L::date, %L::date)$$,
    pg_temp.pe_id('s1'), pg_temp.pe_today() - 6, pg_temp.pe_today()), 'Benchmarks need full analytics');
select pg_temp.pe_chk('A08 Starter: raw traffic events hidden', (select count(*) from shop_traffic_events) = 0);
select pg_temp.pe_chk('A09 Starter: daily traffic table hidden', (select count(*) from shop_traffic_daily) = 0);
select pg_temp.pe_ok('A10 Starter: favourite totals', $$select * from shop_favorite_counts(null, null)$$);
select pg_temp.pe_err('A11 Starter: favourites gained over 90 days refused',
  format($$select * from shop_favorite_counts(null, %L::date)$$, pg_temp.pe_today() - 89), 'basic analytics');
select pg_temp.pe_err('A12 Starter cannot read a Pro cafe',
  format($$select * from shop_traffic_rollup(%L::date, %L::date, array[%L]::uuid[], 'day')$$,
    pg_temp.pe_today() - 6, pg_temp.pe_today(), pg_temp.pe_id('p1')), 'Not allowed');

select pg_temp.pe_as(pg_temp.pe_id('opro'));
select pg_temp.pe_chk('A20 Pro: 180-day rollup covers both cafes x 100 days',
  (select count(*) from shop_traffic_rollup(pg_temp.pe_today() - 179, pg_temp.pe_today(), null, 'day')) = 200);
select pg_temp.pe_ok('A21 Pro: hourly',
  format($$select * from shop_traffic_hourly(%L::date, %L::date, null)$$, pg_temp.pe_today() - 89, pg_temp.pe_today()));
select pg_temp.pe_ok('A22 Pro: benchmark',
  format($$select * from shop_traffic_benchmark(%L, %L::date, %L::date)$$,
    pg_temp.pe_id('p1'), pg_temp.pe_today() - 29, pg_temp.pe_today()));
select pg_temp.pe_chk('A23 Pro: raw events visible for own cafes only', (select count(*) from shop_traffic_events) = 200);
select pg_temp.pe_ok('A24 Pro: favourites gained over 90 days',
  format($$select * from shop_favorite_counts(null, %L::date)$$, pg_temp.pe_today() - 89));

select pg_temp.pe_as(pg_temp.pe_id('ochain'));
select pg_temp.pe_ok('A30 Chain: hourly',
  format($$select * from shop_traffic_hourly(%L::date, %L::date, null)$$, pg_temp.pe_today() - 89, pg_temp.pe_today()));

select pg_temp.pe_as(pg_temp.pe_id('admin'));
select pg_temp.pe_chk('A40 Admin: sees every test cafe over 180 days',
  (select count(distinct shop_id) from shop_traffic_rollup(pg_temp.pe_today() - 179, pg_temp.pe_today(), null, 'day')
   where shop_id in (select v from pe_ids where k in ('s1', 's2', 'p1', 'p2', 'c1', 'c2'))) = 6);
select pg_temp.pe_ok('A41 Admin: benchmark of a Starter cafe',
  format($$select * from shop_traffic_benchmark(%L, %L::date, %L::date)$$,
    pg_temp.pe_id('s1'), pg_temp.pe_today() - 89, pg_temp.pe_today()));

select pg_temp.pe_as(pg_temp.pe_id('rando'));
select pg_temp.pe_err('A50 Signed-in non-owner: rollup refused',
  format($$select * from shop_traffic_rollup(%L::date, %L::date, null, 'day')$$, pg_temp.pe_today() - 6, pg_temp.pe_today()),
  'Not allowed');
select pg_temp.pe_chk('A51 Signed-in non-owner: raw events hidden', (select count(*) from shop_traffic_events) = 0);
reset role;

-- A cafe whose Starter owner has a placement with analytics: full
-- analytics for that cafe only.
insert into public.shop_placements (shop_id, kind, starts_at, ends_at, features)
values (pg_temp.pe_id('s1'), 'partner', now() - interval '1 day', now() + interval '30 days', '{"analytics": true}'::jsonb);
set local role authenticated;
select pg_temp.pe_as(pg_temp.pe_id('ost'));
select pg_temp.pe_chk('A60 Placement analytics: 90 days with null ids returns only the placement cafe',
  (select array_agg(distinct shop_id) from shop_traffic_rollup(pg_temp.pe_today() - 89, pg_temp.pe_today(), null, 'day'))
    = array[pg_temp.pe_id('s1')]);
select pg_temp.pe_err('A61 Placement analytics: naming the plain Starter cafe for 90 days refused',
  format($$select * from shop_traffic_rollup(%L::date, %L::date, array[%L, %L]::uuid[], 'day')$$,
    pg_temp.pe_today() - 89, pg_temp.pe_today(), pg_temp.pe_id('s1'), pg_temp.pe_id('s2')), 'basic analytics');
reset role;
delete from public.shop_placements where shop_id = pg_temp.pe_id('s1');

-- =========================================================
-- B. GALLERY PHOTOS
-- =========================================================
set local role authenticated;
select pg_temp.pe_as(pg_temp.pe_id('ost'));
select pg_temp.pe_err('B01 Starter: 4 photos refused',
  format($$select pg_temp.pe_gallery(%L, pg_temp.pe_keys(%L, 1, 4))$$, pg_temp.pe_id('s1'), pg_temp.pe_id('ost')),
  'Starter plan allows up to 3 featured photos');
select pg_temp.pe_ok('B02 Starter: 3 photos ok',
  format($$select pg_temp.pe_gallery(%L, pg_temp.pe_keys(%L, 1, 3))$$, pg_temp.pe_id('s1'), pg_temp.pe_id('ost')));
select pg_temp.pe_ok('B03 Starter: save other fields without touching photos',
  format($$select pg_temp.pe_gallery(%L, null)$$, pg_temp.pe_id('s1')));
reset role;
-- Grandfathered: s2 already has 8 photos from before the limit.
update public.shops set gallery_object_keys = pg_temp.pe_keys(pg_temp.pe_id('ost'), 1, 8) where id = pg_temp.pe_id('s2');
set local role authenticated;
select pg_temp.pe_as(pg_temp.pe_id('ost'));
select pg_temp.pe_ok('B10 Grandfathered 8 photos: other fields still save',
  format($$select pg_temp.pe_gallery(%L, null)$$, pg_temp.pe_id('s2')));
select pg_temp.pe_ok('B11 Grandfathered 8 photos: resend the same 8',
  format($$select pg_temp.pe_gallery(%L, pg_temp.pe_keys(%L, 1, 8))$$, pg_temp.pe_id('s2'), pg_temp.pe_id('ost')));
select pg_temp.pe_err('B12 Grandfathered: adding a new photo while over the limit refused',
  format($$select pg_temp.pe_gallery(%L, pg_temp.pe_keys(%L, 2, 9))$$, pg_temp.pe_id('s2'), pg_temp.pe_id('ost')), 'keep or remove');
select pg_temp.pe_ok('B13 Grandfathered: removing down to 5 ok',
  format($$select pg_temp.pe_gallery(%L, pg_temp.pe_keys(%L, 1, 5))$$, pg_temp.pe_id('s2'), pg_temp.pe_id('ost')));
select pg_temp.pe_err('B14 Still over 3: adding one refused',
  format($$select pg_temp.pe_gallery(%L, pg_temp.pe_keys(%L, 1, 6))$$, pg_temp.pe_id('s2'), pg_temp.pe_id('ost')),
  'Starter plan allows up to 3');
select pg_temp.pe_as(pg_temp.pe_id('opro'));
select pg_temp.pe_ok('B20 Pro: 8 photos ok',
  format($$select pg_temp.pe_gallery(%L, pg_temp.pe_keys(%L, 1, 8))$$, pg_temp.pe_id('p1'), pg_temp.pe_id('opro')));
select pg_temp.pe_err('B21 Pro: 9 photos refused',
  format($$select pg_temp.pe_gallery(%L, pg_temp.pe_keys(%L, 1, 9))$$, pg_temp.pe_id('p1'), pg_temp.pe_id('opro')),
  'Pro plan allows up to 8');
select pg_temp.pe_as(pg_temp.pe_id('ost'));
select pg_temp.pe_err('B22 Starter owner cannot edit a Pro owner''s cafe',
  format($$select pg_temp.pe_gallery(%L, null)$$, pg_temp.pe_id('p1')), 'only edit cafes you manage');
reset role;

-- =========================================================
-- C. STAMP CARDS
-- =========================================================
set local role authenticated;
select pg_temp.pe_as(pg_temp.pe_id('ost'));
select pg_temp.pe_ok('C01 Starter: first card on s1',
  format($$select save_owner_loyalty_card(pg_temp.pe_card('PE Starter A'), pg_temp.pe_rewards(), array[%L]::uuid[])$$, pg_temp.pe_id('s1')));
select pg_temp.pe_err('C02 Starter: second active card on the same cafe refused',
  format($$select save_owner_loyalty_card(pg_temp.pe_card('PE Starter B'), pg_temp.pe_rewards(), array[%L]::uuid[])$$, pg_temp.pe_id('s1')),
  'Starter plan allows 1 active stamp card');
select pg_temp.pe_err('C03 Starter: one card across two cafes refused',
  format($$select save_owner_loyalty_card(pg_temp.pe_card('PE Starter Multi'), pg_temp.pe_rewards(), array[%L, %L]::uuid[])$$,
    pg_temp.pe_id('s1'), pg_temp.pe_id('s2')), 'needs the Chain plan');
select pg_temp.pe_err('C04 Starter: all-cafes card refused',
  $$select save_owner_loyalty_card(pg_temp.pe_card('PE Starter All'), pg_temp.pe_rewards(), array[]::uuid[], true)$$,
  'needs the Chain plan');
select pg_temp.pe_err('C05 Starter: branded card (custom accent) refused',
  format($$select save_owner_loyalty_card(pg_temp.pe_card('PE Starter Brand', '#112233'), pg_temp.pe_rewards(), array[%L]::uuid[])$$, pg_temp.pe_id('s2')),
  'branding .* needs the Pro plan');
select pg_temp.pe_err('C06 Starter: branded card (background image) refused',
  format($$select save_owner_loyalty_card(pg_temp.pe_card('PE Starter Img', '#D9793B', 'stamp-cards/%s/bg.jpg'), pg_temp.pe_rewards(), array[%L]::uuid[])$$,
    pg_temp.pe_id('ost'), pg_temp.pe_id('s2')), 'branding .* needs the Pro plan');
select pg_temp.pe_ok('C07 Starter: plain card on s2',
  format($$select save_owner_loyalty_card(pg_temp.pe_card('PE Starter C'), pg_temp.pe_rewards(), array[%L]::uuid[])$$, pg_temp.pe_id('s2')));
select pg_temp.pe_err('C08 Starter: editing a card into a branded one refused',
  format($$select save_owner_loyalty_card(pg_temp.pe_card('PE Starter A', '#112233', null, pg_temp.pe_card_id('PE Starter A', %L)), pg_temp.pe_rewards(), array[%L]::uuid[])$$,
    pg_temp.pe_id('ost'), pg_temp.pe_id('s1')), 'branding');

select pg_temp.pe_as(pg_temp.pe_id('opro'));
select pg_temp.pe_ok('C20 Pro: 5 cards on p1 (one branded)',
  format($$
    select save_owner_loyalty_card(pg_temp.pe_card('PE Pro 1', '#112233', 'stamp-cards/%s/bg.jpg'), pg_temp.pe_rewards(), array[%L]::uuid[]);
    select save_owner_loyalty_card(pg_temp.pe_card('PE Pro ' || g), pg_temp.pe_rewards(), array[%L]::uuid[]) from generate_series(2, 5) g;$$,
    pg_temp.pe_id('opro'), pg_temp.pe_id('p1'), pg_temp.pe_id('p1')));
select pg_temp.pe_err('C21 Pro: sixth active card refused',
  format($$select save_owner_loyalty_card(pg_temp.pe_card('PE Pro 6'), pg_temp.pe_rewards(), array[%L]::uuid[])$$, pg_temp.pe_id('p1')),
  'Pro plan allows 5 active stamp cards');
select pg_temp.pe_err('C22 Pro: one card across two cafes refused',
  format($$select save_owner_loyalty_card(pg_temp.pe_card('PE Pro Multi'), pg_temp.pe_rewards(), array[%L, %L]::uuid[])$$,
    pg_temp.pe_id('p1'), pg_temp.pe_id('p2')), 'needs the Chain plan');
reset role;
update public.loyalty_cards set plan_inactive_at = now() where id = pg_temp.pe_card_id('PE Pro 5', pg_temp.pe_id('opro'));
set local role authenticated;
select pg_temp.pe_as(pg_temp.pe_id('opro'));
select pg_temp.pe_ok('C23 Pro: a plan-paused card does not count, so a sixth is allowed',
  format($$select save_owner_loyalty_card(pg_temp.pe_card('PE Pro 6'), pg_temp.pe_rewards(), array[%L]::uuid[])$$, pg_temp.pe_id('p1')));

select pg_temp.pe_as(pg_temp.pe_id('ochain'));
select pg_temp.pe_ok('C30 Chain: branded card shared by both cafes',
  format($$select save_owner_loyalty_card(pg_temp.pe_card('PE Chain Shared', '#112233', 'stamp-cards/%s/bg.jpg'), pg_temp.pe_rewards(), array[%L, %L]::uuid[])$$,
    pg_temp.pe_id('ochain'), pg_temp.pe_id('c1'), pg_temp.pe_id('c2')));
select pg_temp.pe_ok('C31 Chain: 7 more cards on c1 (no limit)',
  format($$select save_owner_loyalty_card(pg_temp.pe_card('PE Chain ' || g), pg_temp.pe_rewards(), array[%L]::uuid[]) from generate_series(1, 7) g$$, pg_temp.pe_id('c1')));
select pg_temp.pe_chk('C32 Chain: c1 now runs 8 active cards',
  (select count(*) from loyalty_card_shops cs join loyalty_cards c on c.id = cs.card_id
   where cs.shop_id = pg_temp.pe_id('c1') and c.cancelled_at is null and c.plan_inactive_at is null) = 8);
select pg_temp.pe_ok('C33 Chain: all-cafes card',
  $$select save_owner_loyalty_card(pg_temp.pe_card('PE Chain All'), pg_temp.pe_rewards(), array[]::uuid[], true)$$);
reset role;

-- =========================================================
-- D. CASHIER SEATS
-- =========================================================
set local role authenticated;
select pg_temp.pe_as(pg_temp.pe_id('ost'));
select pg_temp.pe_err('D01 Starter: cashier invite refused',
  format($$select create_staff_invite(array[%L]::uuid[])$$, pg_temp.pe_id('s1')),
  'Starter plan does not include cashier seats');
select pg_temp.pe_as(pg_temp.pe_id('opro'));
insert into pe_inv select g, (create_staff_invite(array[pg_temp.pe_id('p1')]) ->> 'token') from generate_series(1, 3) g;
select pg_temp.pe_chk('D02 Pro: 3 invites on p1 ok', (select count(*) from pe_inv where tok is not null) = 3);
select pg_temp.pe_err('D03 Pro: a 4th seat refused',
  format($$select create_staff_invite(array[%L]::uuid[])$$, pg_temp.pe_id('p1')), 'using all 3 cashier seats on the Pro plan');
select pg_temp.pe_as(pg_temp.pe_id('b1'));
select pg_temp.pe_ok('D04 Staff accepts an invite', $$select accept_staff_invite((select tok from pe_inv where n = 1))$$);
select pg_temp.pe_chk('D05 Staff: is a cashier of p1 and nothing else',
  is_shop_staff(pg_temp.pe_id('p1')) and not is_shop_staff(pg_temp.pe_id('p2')));
select pg_temp.pe_err('D06 Staff: cannot read analytics',
  format($$select * from shop_traffic_rollup(%L::date, %L::date, null, 'day')$$, pg_temp.pe_today() - 6, pg_temp.pe_today()), 'Not allowed');
select pg_temp.pe_err('D07 Staff: cannot invite more staff',
  format($$select create_staff_invite(array[%L]::uuid[])$$, pg_temp.pe_id('p1')), '.');
select pg_temp.pe_chk('D08 Staff: cannot read any subscription', (select count(*) from owner_subscriptions) = 0);
reset role;

-- =========================================================
-- E. PIONEER SLOTS
-- =========================================================
-- Program on, Pro tier, one per owner. Forced inside the transaction
-- so the case works whatever staging was left at.
update public.program_settings
set value = value || jsonb_build_object('enabled', true, 'tier', 'pro', 'one_per_owner', true, 'exclude_big_chains', true)
where key = 'pioneer';
select pg_temp.pe_chk('E00 Pioneer program row exists', exists (select 1 from public.program_settings where key = 'pioneer'));

select pg_temp.pe_shop('pi1', 'opi');
select pg_temp.pe_shop('pi2', 'opi');
select pg_temp.pe_shop('pi_chain', 'ocard');
update public.shops set is_chain = true where id = pg_temp.pe_id('pi_chain');

set local role authenticated;
select pg_temp.pe_as(pg_temp.pe_id('opi'));
select pg_temp.pe_err('E01 Owner cannot enrol a Pioneer', format($$select admin_enroll_pioneer(%L)$$, pg_temp.pe_id('pi1')), 'Admin only');
select pg_temp.pe_as(pg_temp.pe_id('admin'));
select pg_temp.pe_ok('E02 Admin enrols the first test Pioneer', format($$select admin_enroll_pioneer(%L)$$, pg_temp.pe_id('pi1')));
select pg_temp.pe_err('E03 Same cafe twice refused', format($$select admin_enroll_pioneer(%L)$$, pg_temp.pe_id('pi1')), 'already has a Pioneer record');
select pg_temp.pe_err('E04 Second cafe of the same owner refused (one per owner)',
  format($$select admin_enroll_pioneer(%L)$$, pg_temp.pe_id('pi2')), 'already has a Pioneer slot');
select pg_temp.pe_err('E05 National chain refused', format($$select admin_enroll_pioneer(%L)$$, pg_temp.pe_id('pi_chain')), 'National chains');
select pg_temp.pe_as(pg_temp.pe_id('opi'));
select pg_temp.pe_chk('E06 Pioneer owner sees their own enrolment', (select count(*) from pioneer_enrollments) = 1);
select pg_temp.pe_chk('E07 Pioneer owner sees a Pioneer Pro subscription of their own',
  (select count(*) from owner_subscriptions where source = 'pioneer' and tier = 'pro') = 1);
select pg_temp.pe_as(pg_temp.pe_id('rando'));
select pg_temp.pe_chk('E08 An unrelated user sees no enrolment', (select count(*) from pioneer_enrollments) = 0);
reset role;
select pg_temp.pe_chk('E09 Pioneer cafe is on Pro through the Pioneer subscription',
  (select tier from public.plan_effective(pg_temp.pe_id('pi1'))) = 'pro');

select pg_temp.pe_note('E10 Fill the remaining Pioneer slots', (r not like 'too many%'), r) from (select pg_temp.pe_fill_pioneers() r) x;
select pg_temp.pe_shop('pi_over', 'ocard');
select pg_temp.pe_chk('E11 All slots are now used',
  (select slots_remaining = 0 from public.pioneer_slot_counts()),
  (select 'remaining=' || slots_remaining || ' used=' || slots_used || ' total=' || slots_total from public.pioneer_slot_counts()));
set local role authenticated;
select pg_temp.pe_as(pg_temp.pe_id('admin'));
select pg_temp.pe_err('E12 The next Pioneer after the last slot (the 51st) is refused',
  format($$select admin_enroll_pioneer(%L)$$, pg_temp.pe_id('pi_over')), 'Pioneer slots are taken');
reset role;
select pg_temp.pe_chk('E13 Used slots never exceed the total',
  (select slots_used <= slots_total from public.pioneer_slot_counts()));
select pg_temp.pe_chk('E14 No enrolment row exists for the refused cafe',
  not exists (select 1 from public.pioneer_enrollments where shop_id = pg_temp.pe_id('pi_over')));

-- =========================================================
-- F. OWNERSHIP TRANSFER ENDS THE OLD PRO
-- =========================================================
select pg_temp.pe_shop('tr', 'ocard');
select pg_temp.pe_sub('sub_tr', 'ocard', 'pro', array['tr']);
select pg_temp.pe_chk('F01 Before transfer: cafe is Pro',
  (select tier from public.plan_effective(pg_temp.pe_id('tr'))) = 'pro');
set local role authenticated;
select pg_temp.pe_as(pg_temp.pe_id('admin'));
select pg_temp.pe_ok('F02 Admin removes the old owner''s claim',
  format($$select admin_remove_shop_claim((select id from shop_claims where shop_id = %L and claimant_id = %L and status = 'verified'), 'Plans verify: transfer')$$,
    pg_temp.pe_id('tr'), pg_temp.pe_id('ocard')));
reset role;
insert into public.shop_claims (shop_id, claimant_id, status, evidence_note, contact_email)
values (pg_temp.pe_id('tr'), pg_temp.pe_id('onew'), 'verified', 'I bought this cafe (plans verify script).', 'pe@plans-entitlements.invalid');
select pg_temp.pe_chk('F03 After transfer: the cafe is Starter, the old Pro does not follow it',
  (select tier || '/' || state from public.plan_effective(pg_temp.pe_id('tr'))) = 'starter/starter',
  (select tier || '/' || state from public.plan_effective(pg_temp.pe_id('tr'))));
select pg_temp.pe_chk('F04 After transfer: the old owner''s subscription row still exists (history kept)',
  exists (select 1 from public.owner_subscriptions where id = pg_temp.pe_id('sub_tr')));
set local role authenticated;
select pg_temp.pe_as(pg_temp.pe_id('onew'));
select pg_temp.pe_err('F05 New owner (Starter): 4 photos refused',
  format($$select pg_temp.pe_gallery(%L, pg_temp.pe_keys(%L, 1, 4))$$, pg_temp.pe_id('tr'), pg_temp.pe_id('onew')), 'Starter plan allows up to 3');
select pg_temp.pe_err('F06 New owner (Starter): no cashier seats',
  format($$select create_staff_invite(array[%L]::uuid[])$$, pg_temp.pe_id('tr')), 'does not include cashier seats');
select pg_temp.pe_chk('F07 New owner cannot read the old owner''s subscription', (select count(*) from owner_subscriptions) = 0);
reset role;

-- =========================================================
-- G. EXPIRY -> GRACE -> STARTER
-- =========================================================
select pg_temp.pe_shop('ex', 'oexp');
-- Ended 2 days ago, grace runs 5 more days.
select pg_temp.pe_sub('sub_ex', 'oexp', 'pro', array['ex'], 'comp', interval '60 days', interval '-2 days', interval '5 days');
select pg_temp.pe_chk('G01 In grace: still the paid tier, flagged in_grace',
  (select tier || '/' || state || '/' || in_grace::text from public.plan_effective(pg_temp.pe_id('ex'))) = 'pro/grace/true',
  (select tier || '/' || state || '/' || in_grace::text from public.plan_effective(pg_temp.pe_id('ex'))));
select pg_temp.pe_chk('G02 In grace: plan features still apply', public.shop_has_feature(pg_temp.pe_id('ex'), 'analytics_full'));
set local role authenticated;
select pg_temp.pe_as(pg_temp.pe_id('oexp'));
select pg_temp.pe_ok('G03 In grace: 90-day analytics still allowed',
  format($$select * from shop_traffic_rollup(%L::date, %L::date, null, 'day')$$, pg_temp.pe_today() - 89, pg_temp.pe_today()));
reset role;
-- Grace over.
update public.owner_subscriptions set grace_until = ends_at where id = pg_temp.pe_id('sub_ex');
select pg_temp.pe_chk('G04 After grace: Starter', (select tier || '/' || state from public.plan_effective(pg_temp.pe_id('ex'))) = 'starter/starter',
  (select tier || '/' || state from public.plan_effective(pg_temp.pe_id('ex'))));
select pg_temp.pe_chk('G05 After grace: plan features gone', not public.shop_has_feature(pg_temp.pe_id('ex'), 'analytics_full'));
set local role authenticated;
select pg_temp.pe_as(pg_temp.pe_id('oexp'));
select pg_temp.pe_err('G06 After grace: 90-day analytics refused',
  format($$select * from shop_traffic_rollup(%L::date, %L::date, null, 'day')$$, pg_temp.pe_today() - 89, pg_temp.pe_today()), 'basic analytics');
reset role;
-- Scheduled and cancelled subscriptions are not in force.
select pg_temp.pe_shop('ex2', 'oexp');
select pg_temp.pe_sub('sub_ex2', 'oexp', 'pro', array['ex2'], 'comp', interval '-5 days');
select pg_temp.pe_chk('G07 A subscription that starts in the future is not in force',
  (select tier from public.plan_effective(pg_temp.pe_id('ex2'))) = 'starter');
update public.owner_subscriptions set starts_at = now() - interval '10 days' where id = pg_temp.pe_id('sub_ex2');
select pg_temp.pe_chk('G08 Once started it is Pro', (select tier from public.plan_effective(pg_temp.pe_id('ex2'))) = 'pro');
update public.owner_subscriptions set status = 'cancelled', cancelled_at = now() where id = pg_temp.pe_id('sub_ex2');
select pg_temp.pe_chk('G09 Cancelled is Starter at once', (select tier from public.plan_effective(pg_temp.pe_id('ex2'))) = 'starter');

-- =========================================================
-- H. DOWNGRADE: DEFAULT RETENTION AND OWNER CHOICE
-- =========================================================
-- Two owners, one cafe each, four cards each (created 40/30/20/10
-- days ago). Both Pro subscriptions ended 2 days ago and grace has
-- 5 days left, so the downgrade is pending.
select pg_temp.pe_shop('dg1', 'odg1');
select pg_temp.pe_shop('dg2', 'odg2');
select pg_temp.pe_sub('sub_dg1', 'odg1', 'pro', array['dg1'], 'comp', interval '60 days', interval '-2 days', interval '5 days');
select pg_temp.pe_sub('sub_dg2', 'odg2', 'pro', array['dg2'], 'comp', interval '60 days', interval '-2 days', interval '5 days');
select pg_temp.pe_mk_card('dg1_a1', pg_temp.pe_id('dg1'), interval '40 days', pg_temp.pe_id('odg1'));
select pg_temp.pe_mk_card('dg1_a2', pg_temp.pe_id('dg1'), interval '30 days', pg_temp.pe_id('odg1'));
select pg_temp.pe_mk_card('dg1_a3', pg_temp.pe_id('dg1'), interval '20 days', pg_temp.pe_id('odg1'));
select pg_temp.pe_mk_card('dg1_a4', pg_temp.pe_id('dg1'), interval '10 days', pg_temp.pe_id('odg1'));
select pg_temp.pe_mk_card('dg2_a1', pg_temp.pe_id('dg2'), interval '40 days', pg_temp.pe_id('odg2'));
select pg_temp.pe_mk_card('dg2_a2', pg_temp.pe_id('dg2'), interval '30 days', pg_temp.pe_id('odg2'));
select pg_temp.pe_mk_card('dg2_a3', pg_temp.pe_id('dg2'), interval '20 days', pg_temp.pe_id('odg2'));
select pg_temp.pe_mk_card('dg2_a4', pg_temp.pe_id('dg2'), interval '10 days', pg_temp.pe_id('odg2'));
-- Customer progress on the oldest card of cafe 1 (must survive).
insert into public.loyalty_enrollments (card_id, customer_id, cycle, stamps, qr_token, short_code, status)
values (pg_temp.pe_id('dg1_a1'), pg_temp.pe_id('cust'), 1, 2, repeat('x', 22), 'KD-AAAAAAAA', 'active');

set local role authenticated;
select pg_temp.pe_as(pg_temp.pe_id('odg1'));
select pg_temp.pe_chk('H01 Grace: Starter limit is 1 card, over by 3, newest card is the default',
  (select (c #>> '{stamp_cards,limit}')::int = 1
      and (c #>> '{stamp_cards,over_by}')::int = 3
      and (c ->> 'needs_choice')::boolean
      and c #> '{stamp_cards,default_keep_ids}' = to_jsonb(array[pg_temp.pe_id('dg1_a4')])
   from jsonb_array_elements(my_downgrade_status() -> 'cafes') c where c ->> 'shop_id' = pg_temp.pe_id('dg1')::text),
  (select (c -> 'stamp_cards')::text from jsonb_array_elements(my_downgrade_status() -> 'cafes') c limit 1));
select pg_temp.pe_err('H02 Choice: more than the limit refused',
  format($$select choose_downgrade_cards(%L, array[%L, %L]::uuid[])$$, pg_temp.pe_id('dg1'), pg_temp.pe_id('dg1_a1'), pg_temp.pe_id('dg1_a2')),
  'keeps up to 1');
select pg_temp.pe_err('H03 Choice: a card from another cafe refused',
  format($$select choose_downgrade_cards(%L, array[%L]::uuid[])$$, pg_temp.pe_id('dg1'), pg_temp.pe_id('dg2_a1')), 'running at');
select pg_temp.pe_err('H04 Choice: someone else''s cafe refused',
  format($$select choose_downgrade_cards(%L, array[%L]::uuid[])$$, pg_temp.pe_id('dg2'), pg_temp.pe_id('dg2_a1')), 'cafes you manage');
select pg_temp.pe_as(pg_temp.pe_id('odg2'));
select pg_temp.pe_ok('H05 Owner 2 chooses the OLDEST card to keep',
  format($$select choose_downgrade_cards(%L, array[%L]::uuid[])$$, pg_temp.pe_id('dg2'), pg_temp.pe_id('dg2_a1')));
reset role;
select pg_temp.pe_chk('H06 During grace nothing is paused yet',
  not exists (select 1 from public.loyalty_cards c join public.loyalty_card_shops cs on cs.card_id = c.id
              where cs.shop_id in (pg_temp.pe_id('dg1'), pg_temp.pe_id('dg2')) and c.plan_inactive_at is not null));

-- Grace ends for both.
update public.owner_subscriptions set grace_until = now() - interval '1 minute'
where id in (pg_temp.pe_id('sub_dg1'), pg_temp.pe_id('sub_dg2'));
select set_config('request.jwt.claims', '', true);
select public.plan_downgrade_run(array[pg_temp.pe_id('dg1'), pg_temp.pe_id('dg2')]);

select pg_temp.pe_chk('H10 No owner choice: only the newest card (a4) stays active',
  (select array_agg(c.id) from public.loyalty_cards c join public.loyalty_card_shops cs on cs.card_id = c.id
   where cs.shop_id = pg_temp.pe_id('dg1') and c.plan_inactive_at is null) = array[pg_temp.pe_id('dg1_a4')],
  (select string_agg(c.name || ':' || coalesce(c.plan_inactive_at::text, 'active'), ', ' order by c.created_at)
   from public.loyalty_cards c join public.loyalty_card_shops cs on cs.card_id = c.id where cs.shop_id = pg_temp.pe_id('dg1')));
select pg_temp.pe_chk('H11 No owner choice: the other three are inactive, not deleted',
  (select count(*) from public.loyalty_cards c join public.loyalty_card_shops cs on cs.card_id = c.id
   where cs.shop_id = pg_temp.pe_id('dg1') and c.plan_inactive_at is not null and c.cancelled_at is null) = 3);
select pg_temp.pe_chk('H12 Data intact: rewards and customer stamps still there',
  (select count(*) from public.loyalty_rewards where card_id = pg_temp.pe_id('dg1_a1')) = 2
  and (select stamps from public.loyalty_enrollments where card_id = pg_temp.pe_id('dg1_a1')) = 2);
select pg_temp.pe_chk('H13 Owner choice: only the chosen (oldest) card stays active',
  (select array_agg(c.id) from public.loyalty_cards c join public.loyalty_card_shops cs on cs.card_id = c.id
   where cs.shop_id = pg_temp.pe_id('dg2') and c.plan_inactive_at is null) = array[pg_temp.pe_id('dg2_a1')]);
select pg_temp.pe_chk('H14 Owner choice: the three unchosen cards are inactive with data intact',
  (select count(*) from public.loyalty_cards c join public.loyalty_card_shops cs on cs.card_id = c.id
   where cs.shop_id = pg_temp.pe_id('dg2') and c.plan_inactive_at is not null) = 3
  and (select count(*) from public.loyalty_rewards where card_id in (pg_temp.pe_id('dg2_a2'), pg_temp.pe_id('dg2_a3'), pg_temp.pe_id('dg2_a4'))) = 6);
select pg_temp.pe_chk('H15 Downgrade events recorded: choice owner vs default',
  (select choice from public.plan_downgrade_events where shop_id = pg_temp.pe_id('dg2')) = 'owner'
  and (select choice from public.plan_downgrade_events where shop_id = pg_temp.pe_id('dg1')) = 'default');
select pg_temp.pe_chk('H16 Both cafes are Starter now',
  (select count(*) from public.plan_effective(pg_temp.pe_id('dg1')) where tier = 'starter') = 1
  and (select count(*) from public.plan_effective(pg_temp.pe_id('dg2')) where tier = 'starter') = 1);
-- Idempotent.
select public.plan_downgrade_run(array[pg_temp.pe_id('dg1'), pg_temp.pe_id('dg2')]);
select pg_temp.pe_chk('H17 Running it again changes nothing',
  (select count(*) from public.loyalty_cards c join public.loyalty_card_shops cs on cs.card_id = c.id
   where cs.shop_id in (pg_temp.pe_id('dg1'), pg_temp.pe_id('dg2')) and c.plan_inactive_at is null) = 2);
set local role authenticated;
select pg_temp.pe_as(pg_temp.pe_id('odg1'));
select pg_temp.pe_chk('H18 An inactive card is shown to its owner as inactive',
  (select x ->> 'state' from jsonb_array_elements(list_my_loyalty_cards()) x where x ->> 'id' = pg_temp.pe_id('dg1_a2')::text) = 'inactive');
reset role;
set local role anon;
select pg_temp.pe_as(null);
select pg_temp.pe_chk('H19 Anon cannot see inactive cards; the live one is visible',
  (select count(*) from public.loyalty_cards where id = pg_temp.pe_id('dg1_a2')) = 0
  and (select count(*) from public.loyalty_cards where id = pg_temp.pe_id('dg1_a4')) = 1);
reset role;

-- =========================================================
-- I. ROW LEVEL SECURITY: OWNERS CANNOT READ OTHER ACCOUNTS
-- =========================================================
insert into public.plan_requests (owner_id, requested_tier, message)
values (pg_temp.pe_id('ost'), 'pro', 'PE request starter'), (pg_temp.pe_id('opro'), 'chain', 'PE request pro');

set local role authenticated;
select pg_temp.pe_as(pg_temp.pe_id('ost'));
select pg_temp.pe_chk('I01 Starter owner: no subscriptions at all', (select count(*) from owner_subscriptions) = 0);
select pg_temp.pe_chk('I02 Starter owner: sees only their own plan request',
  (select count(*) from plan_requests) = 1 and (select count(*) from plan_requests where owner_id <> pg_temp.pe_id('ost')) = 0);
select pg_temp.pe_chk('I03 Starter owner: no subscription cafe links', (select count(*) from owner_subscription_shops) = 0);
select pg_temp.pe_chk('I04 Starter owner: cannot read plan tiers or program settings',
  (select count(*) from plan_tiers) = 0 and (select count(*) from program_settings) = 0);
select pg_temp.pe_as(pg_temp.pe_id('opro'));
select pg_temp.pe_chk('I05 Pro owner: sees exactly their own subscription',
  (select count(*) from owner_subscriptions) = 1 and (select count(*) from owner_subscriptions where owner_id <> pg_temp.pe_id('opro')) = 0);
select pg_temp.pe_chk('I06 Pro owner: sees only their own plan request',
  (select count(*) from plan_requests where owner_id <> pg_temp.pe_id('opro')) = 0 and (select count(*) from plan_requests) = 1);
select pg_temp.pe_chk('I07 Pro owner: sees only their cafes on the subscription',
  (select count(*) from owner_subscription_shops) = 2
  and (select count(*) from owner_subscription_shops where shop_id not in (pg_temp.pe_id('p1'), pg_temp.pe_id('p2'))) = 0);
select pg_temp.pe_chk('I08 Pro owner: cannot read another owner''s Pioneer enrolment',
  (select count(*) from pioneer_enrollments) = 0);
select pg_temp.pe_err('I09 Pro owner: cannot write a subscription',
  format($$insert into owner_subscriptions (owner_id, tier, source) values (%L, 'chain', 'comp')$$, pg_temp.pe_id('opro')), 'permission denied|row-level security');
select pg_temp.pe_err('I10 Pro owner: cannot raise their own tier',
  format($$update owner_subscriptions set tier = 'chain' where owner_id = %L$$, pg_temp.pe_id('opro')), 'permission denied|row-level security');
select pg_temp.pe_chk('I11 Pro owner: admin-only columns are not readable',
  not has_column_privilege('authenticated', 'public.owner_subscriptions', 'admin_notes', 'select'));
select pg_temp.pe_as(pg_temp.pe_id('admin'));
select pg_temp.pe_chk('I12 Admin: reads every subscription',
  (select count(*) from owner_subscriptions where id in (pg_temp.pe_id('sub_pro'), pg_temp.pe_id('sub_chain'))) = 2);
select pg_temp.pe_chk('I13 Admin: reads both plan requests', (select count(*) from plan_requests where message like 'PE request %') = 2);
select pg_temp.pe_chk('I14 Admin: reads plan tiers', (select count(*) from plan_tiers) >= 3);
reset role;
set local role anon;
select pg_temp.pe_as(null);
select pg_temp.pe_err('I20 Anon: subscriptions denied', $$select count(*) from owner_subscriptions$$, 'permission denied');
select pg_temp.pe_err('I21 Anon: plan requests denied', $$select count(*) from plan_requests$$, 'permission denied');
select pg_temp.pe_err('I22 Anon: pioneer enrolments denied', $$select count(*) from pioneer_enrollments$$, 'permission denied');
select pg_temp.pe_err('I23 Anon: plan tiers denied', $$select count(*) from plan_tiers$$, 'permission denied');
select pg_temp.pe_err('I24 Anon: program settings denied', $$select count(*) from program_settings$$, 'permission denied');
select pg_temp.pe_ok('I25 Anon: public plan catalog readable', $$select get_plan_catalog()$$);
select pg_temp.pe_ok('I26 Anon: public pin/priority flags readable', $$select * from plan_public_flags()$$);
reset role;

-- =========================================================
-- J. ANON (AND AUTHENTICATED) EXECUTE
-- =========================================================
-- Every function the plan migrations (20261215-20261219) create or
-- replace, matched by name. Anon may run only the public catalog
-- reads and the pure loyalty state helpers.
create temp table pe_fn as
select p.oid, p.proname, pg_get_function_identity_arguments(p.oid) as args
from pg_proc p
where p.pronamespace = 'public'::regnamespace
  and p.proname = any (string_to_array(
    'accept_staff_invite add_loyalty_stamps admin_assign_subscription admin_cancel_subscription admin_claim_context admin_end_pioneer admin_enroll_pioneer admin_extend_pioneer admin_extend_subscription admin_handle_plan_request admin_list_owner_subscriptions admin_list_plan_requests admin_list_plan_tiers admin_list_program_settings admin_pioneer_overview admin_set_program_setting admin_update_plan_tier admin_verify_claim analytics_basic_window_ok analytics_full_shop_ids analytics_has_basic analytics_has_full analytics_plan_scope apply_plan_downgrades choose_downgrade_cards create_staff_invite get_plan_catalog join_loyalty_card list_my_loyalty_cards lookup_loyalty_qr loyalty_apply_delta loyalty_card_is_live loyalty_card_json loyalty_card_state my_downgrade_status my_owner_plan owner_cafe_count pioneer_lock pioneer_slot_counts pioneer_sync_free_until plan_admin_append_note plan_admin_date_label plan_admin_grace plan_admin_pioneer_json plan_admin_request_json plan_admin_setting_value plan_admin_subscription_json plan_admin_text plan_admin_tier_json plan_apply_gallery_limit plan_apply_seat_limit plan_card_keep_pass plan_downgrade_cafe_json plan_downgrade_due plan_downgrade_grace_notices plan_downgrade_run plan_effective plan_effective_all plan_gate_label plan_last_ended_subscription plan_limit_value plan_lock_shops plan_notify_restore plan_public_flags plan_restore_shop plan_setting_int plan_subscription_coverage_end plan_tables_before_write plan_tier_at plan_window_state redeem_loyalty_voucher request_plan_upgrade restore_plan_cards save_owner_loyalty_card shop_favorite_counts shop_has_feature shop_limit shop_plan shop_traffic_benchmark shop_traffic_hourly shop_traffic_rollup shop_usage update_owner_shop',
    ' '));
select pg_temp.pe_chk('J00 The function list resolved (at least 70 functions found)', (select count(*) from pe_fn) >= 70,
  (select count(*)::text from pe_fn));
select pg_temp.pe_chk('J01 anon has no execute on any plan function except the public reads',
  not exists (
    select 1 from pe_fn f
    where has_function_privilege('anon', f.oid, 'execute')
      and f.proname not in ('get_plan_catalog', 'plan_public_flags', 'loyalty_card_state', 'loyalty_card_is_live')),
  (select string_agg(f.proname || '(' || f.args || ')', ', ') from pe_fn f
   where has_function_privilege('anon', f.oid, 'execute')
     and f.proname not in ('get_plan_catalog', 'plan_public_flags', 'loyalty_card_state', 'loyalty_card_is_live')));
select pg_temp.pe_chk('J02 anon keeps only the four allowed reads',
  (select count(distinct f.proname) from pe_fn f where has_function_privilege('anon', f.oid, 'execute')) = 4,
  (select string_agg(distinct f.proname, ', ') from pe_fn f where has_function_privilege('anon', f.oid, 'execute')));
select pg_temp.pe_chk('J03 authenticated has no execute on the internal helpers',
  not exists (
    select 1 from pe_fn f
    where f.proname in ('plan_effective', 'plan_effective_all', 'plan_limit_value', 'shop_limit', 'shop_usage', 'plan_setting_int',
                        'plan_window_state', 'plan_gate_label', 'analytics_has_full', 'analytics_has_basic', 'analytics_plan_scope',
                        'plan_downgrade_run', 'plan_downgrade_due', 'plan_restore_shop', 'pioneer_lock', 'pioneer_slot_counts')
      and has_function_privilege('authenticated', f.oid, 'execute')),
  (select string_agg(f.proname, ', ') from pe_fn f
   where f.proname in ('plan_effective', 'plan_effective_all', 'plan_limit_value', 'shop_limit', 'shop_usage', 'plan_setting_int',
                       'plan_window_state', 'plan_gate_label', 'analytics_has_full', 'analytics_has_basic', 'analytics_plan_scope',
                       'plan_downgrade_run', 'plan_downgrade_due', 'plan_restore_shop', 'pioneer_lock', 'pioneer_slot_counts')
     and has_function_privilege('authenticated', f.oid, 'execute')));
select pg_temp.pe_chk('J04 authenticated cannot run the cron jobs; service_role can',
  not has_function_privilege('authenticated', 'public.apply_plan_downgrades()', 'execute')
  and not has_function_privilege('authenticated', 'public.restore_plan_cards(uuid)', 'execute')
  and has_function_privilege('service_role', 'public.apply_plan_downgrades()', 'execute')
  and has_function_privilege('service_role', 'public.restore_plan_cards(uuid)', 'execute'));
select pg_temp.pe_chk('J05 admin_* functions: no anon, authenticated can call (admin check is inside)',
  not exists (select 1 from pe_fn f where f.proname like 'admin\_%' and has_function_privilege('anon', f.oid, 'execute'))
  and (select bool_and(has_function_privilege('authenticated', f.oid, 'execute')) from pe_fn f
       where f.proname in ('admin_assign_subscription', 'admin_cancel_subscription', 'admin_enroll_pioneer', 'admin_end_pioneer',
                           'admin_extend_pioneer', 'admin_set_program_setting', 'admin_update_plan_tier', 'admin_verify_claim')));
-- Direct calls as anon, to prove the grants bite at runtime too.
set local role anon;
select pg_temp.pe_as(null);
select pg_temp.pe_err('J10 anon: shop_traffic_rollup denied', $$select * from shop_traffic_rollup(current_date - 6, current_date, null, 'day')$$, 'permission denied');
select pg_temp.pe_err('J11 anon: shop_traffic_hourly denied', $$select * from shop_traffic_hourly(current_date - 6, current_date, null)$$, 'permission denied');
select pg_temp.pe_err('J12 anon: shop_traffic_benchmark denied', $$select * from shop_traffic_benchmark(null, current_date - 6, current_date)$$, 'permission denied');
select pg_temp.pe_err('J13 anon: update_owner_shop denied', $$select update_owner_shop(null, null, null, null, null, null)$$, 'permission denied');
select pg_temp.pe_err('J14 anon: save_owner_loyalty_card denied', $$select save_owner_loyalty_card(null, null, null)$$, 'permission denied');
select pg_temp.pe_err('J15 anon: create_staff_invite denied', $$select create_staff_invite(null)$$, 'permission denied');
select pg_temp.pe_err('J16 anon: my_owner_plan denied', $$select my_owner_plan()$$, 'permission denied');
select pg_temp.pe_err('J17 anon: shop_plan denied', $$select shop_plan(null)$$, 'permission denied');
select pg_temp.pe_err('J18 anon: request_plan_upgrade denied', $$select request_plan_upgrade('pro', null, null)$$, 'permission denied');
select pg_temp.pe_err('J19 anon: admin_enroll_pioneer denied', $$select admin_enroll_pioneer(null)$$, 'permission denied');
select pg_temp.pe_err('J20 anon: apply_plan_downgrades denied', $$select apply_plan_downgrades()$$, 'permission denied');
reset role;
set local role authenticated;
select pg_temp.pe_as(pg_temp.pe_id('ost'));
select pg_temp.pe_err('J30 authenticated: plan_effective is not callable', format($$select * from plan_effective(%L)$$, pg_temp.pe_id('s1')), 'permission denied');
select pg_temp.pe_err('J31 authenticated: shop_limit is not callable', format($$select shop_limit(%L, 'stamp_cards')$$, pg_temp.pe_id('s1')), 'permission denied');
select pg_temp.pe_err('J32 authenticated: plan_gate_label is not callable', $$select plan_gate_label(null)$$, 'permission denied');
select pg_temp.pe_err('J33 authenticated: apply_plan_downgrades is not callable', $$select apply_plan_downgrades()$$, 'permission denied');
select pg_temp.pe_err('J34 non-admin: admin_enroll_pioneer says Admin only', format($$select admin_enroll_pioneer(%L)$$, pg_temp.pe_id('s1')), 'Admin only');
select pg_temp.pe_err('J36 non-admin: admin_set_program_setting says Admin only', $$select admin_set_program_setting('pioneer.enabled', 'false'::jsonb)$$, 'Admin only');
reset role;

-- =========================================================
-- K. REGRESSION: THEME AND POSTER STILL WORK THROUGH shop_has_feature
-- =========================================================
-- s2 gets a running placement with theme + ad_poster (no plan).
insert into public.shop_placements (shop_id, kind, starts_at, ends_at, features)
values (pg_temp.pe_id('s2'), 'partner', now() - interval '1 day', now() + interval '30 days',
        '{"theme": true, "ad_poster": true}'::jsonb);
select pg_temp.pe_chk('K01 Placement-only cafe: Starter plan, but placement features on',
  (select tier from public.plan_effective(pg_temp.pe_id('s2'))) = 'starter'
  and public.shop_has_feature(pg_temp.pe_id('s2'), 'theme')
  and public.shop_has_feature(pg_temp.pe_id('s2'), 'ad_poster')
  and not public.shop_has_feature(pg_temp.pe_id('s2'), 'analytics_full'));
select pg_temp.pe_chk('K02 A plain Starter cafe (s1) has neither',
  not public.shop_has_feature(pg_temp.pe_id('s1'), 'theme') and not public.shop_has_feature(pg_temp.pe_id('s1'), 'ad_poster'));
select pg_temp.pe_chk('K03 A Pro cafe gets theme and ad_poster from the plan',
  public.shop_has_feature(pg_temp.pe_id('p1'), 'theme') and public.shop_has_feature(pg_temp.pe_id('p1'), 'ad_poster'));
set local role authenticated;
select pg_temp.pe_as(pg_temp.pe_id('ost'));
select pg_temp.pe_ok('K10 Theme RPC works on the placement-only cafe',
  format($$select apply_owner_shop_theme(array[%L]::uuid[], '#2F6B4F', '#1C1917', '#F3F6F2')$$, pg_temp.pe_id('s2')));
select pg_temp.pe_chk('K11 Theme was stamped',
  (select theme_button_hex from shops where id = pg_temp.pe_id('s2')) = '#2F6B4F');
select pg_temp.pe_err('K12 Theme RPC still refused on the plain Starter cafe',
  format($$select apply_owner_shop_theme(array[%L]::uuid[], '#2F6B4F', '#1C1917', '#F3F6F2')$$, pg_temp.pe_id('s1')),
  'Theme is off until a partnership');
select pg_temp.pe_ok('K13 Poster RPC works on the placement-only cafe',
  format($$select publish_owner_poster(array[%L]::uuid[], 'shop-posters/%s/pe-poster.jpg')$$, pg_temp.pe_id('s2'), pg_temp.pe_id('ost')));
select pg_temp.pe_err('K14 Poster RPC still refused on the plain Starter cafe',
  format($$select publish_owner_poster(array[%L]::uuid[], 'shop-posters/%s/pe-poster2.jpg')$$, pg_temp.pe_id('s1'), pg_temp.pe_id('ost')),
  'Ad Poster is not enabled');
select pg_temp.pe_as(pg_temp.pe_id('opro'));
select pg_temp.pe_ok('K15 Theme RPC works on a Pro cafe through the plan',
  format($$select apply_owner_shop_theme(array[%L]::uuid[], '#2F6B4F', '#1C1917', '#F3F6F2')$$, pg_temp.pe_id('p1')));
select pg_temp.pe_ok('K16 Poster RPC works on a Pro cafe through the plan',
  format($$select publish_owner_poster(array[%L]::uuid[], 'shop-posters/%s/pe-poster3.jpg')$$, pg_temp.pe_id('p1'), pg_temp.pe_id('opro')));
select pg_temp.pe_as(pg_temp.pe_id('b1'));
select pg_temp.pe_err('K17 Staff (not owner) cannot stamp a theme',
  format($$select apply_owner_shop_theme(array[%L]::uuid[], '#2F6B4F', '#1C1917', '#F3F6F2')$$, pg_temp.pe_id('p1')),
  'Theme is off');
reset role;
-- An ended placement stops counting.
update public.shop_placements set ends_at = now() - interval '1 minute' where shop_id = pg_temp.pe_id('s2');
select pg_temp.pe_chk('K20 Ended placement no longer grants the feature', not public.shop_has_feature(pg_temp.pe_id('s2'), 'theme'));

-- =========================================================
-- END: report, then rollback
-- =========================================================
create function pg_temp.pe_finish() returns void
language plpgsql as $$
declare
  passed integer;
  failed integer;
  report text;
begin
  select count(*) filter (where ok), count(*) filter (where not ok) into passed, failed from pe_res;
  select string_agg(case when ok then 'PASS  ' else 'FAIL  ' end || label || case when ok or detail is null then '' else '  -> ' || detail end,
                    E'\n' order by n) into report from pe_res;
  raise exception 'plans_entitlements: % PASS, % FAIL (all changes rolled back)', passed, failed
    using detail = report, hint = 'Run ROLLBACK; if your client keeps the transaction open.';
end $$;

select pg_temp.pe_finish();

rollback;

-- =========================================================
-- MANUAL TEST: two admins race for the last Pioneer slot
-- =========================================================
-- One session cannot prove the advisory lock, so use two. Do this on
-- STAGING with two SQL editor tabs (or two psql sessions). It writes
-- real rows, so clean up at the end.
--
-- 0. Pick two approved cafes with a verified owner and NO pioneer row
--    each, owned by different accounts (X and Y), and an admin id.
--      select s.id, s.name, c.claimant_id
--      from public.shops s join public.shop_claims c on c.shop_id = s.id and c.status = 'verified'
--      where s.status = 'approved'
--        and not exists (select 1 from public.pioneer_enrollments pe where pe.shop_id = s.id)
--      limit 10;
--
-- 1. Leave exactly ONE slot. Read the counts, then set the total to
--    used + 1 as an admin (audited):
--      select * from public.pioneer_slot_counts();
--      begin;
--      select set_config('request.jwt.claims', '{"sub":"<ADMIN_ID>","role":"authenticated"}', true);
--      set local role authenticated;
--      select public.admin_set_program_setting('pioneer.slots_total', to_jsonb(<used + 1>));
--      commit;
--
-- 2. Session A:
--      begin;
--      select set_config('request.jwt.claims', '{"sub":"<ADMIN_ID>","role":"authenticated"}', true);
--      set local role authenticated;
--      select public.admin_enroll_pioneer('<CAFE_X>');   -- succeeds; DO NOT COMMIT YET
--
-- 3. Session B (while A is still open):
--      begin;
--      select set_config('request.jwt.claims', '{"sub":"<ADMIN_ID>","role":"authenticated"}', true);
--      set local role authenticated;
--      select public.admin_enroll_pioneer('<CAFE_Y>');   -- must BLOCK (waiting for A's advisory lock)
--
-- 4. Session A: commit;
--
-- 5. Session B must now return an error: "All N Pioneer slots are taken."
--    Then in B: rollback;
--
-- Expected: exactly one enrolment for the two cafes.
--      select shop_id, status from public.pioneer_enrollments where shop_id in ('<CAFE_X>', '<CAFE_Y>');
--      -- one row (CAFE_X). select * from public.pioneer_slot_counts(); -> slots_remaining = 0.
-- Fail = B did not block, or both rows exist, or slots_used > slots_total.
-- Extra: repeat with the order swapped, and once in a REPEATABLE READ
-- session (begin isolation level repeatable read): admin_enroll_pioneer
-- must refuse with "READ COMMITTED".
--
-- 6. Clean up (as admin, audited): end the test Pioneer and restore the total.
--      select public.admin_end_pioneer(...);   -- check the signature in db/20261219_plan_admin_rpcs.sql first
--      select public.admin_set_program_setting('pioneer.slots_total', to_jsonb(<original total, normally 50>));
--    If the enrolment should not exist at all, ask an engineer to delete the
--    pioneer_enrollments and owner_subscriptions rows it created.
