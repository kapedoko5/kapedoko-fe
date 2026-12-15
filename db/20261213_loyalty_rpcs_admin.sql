-- =========================================================
-- KapéDoko — Stamp cards: admin RPCs
-- =========================================================
-- Run AFTER 20261213_loyalty_rpcs.sql.
-- Safe to re-run. Functions only.
--
-- Every function checks is_admin() first and writes one
-- admin_audit_log row through admin_write_audit. Admins can
-- override the lock rule with p_force (sets app.loyalty_force
-- for this transaction only; loyalty_force_enabled() re-checks
-- is_admin()). Staff memberships: admin_remove_shop_staff in
-- 20261212_shop_staff.sql.
--
-- admin_save_loyalty_card     any approved cafes, p_force, enabled
-- admin_delete_loyalty_card   hard delete, cascades progress
-- admin_adjust_stamps         +/- stamps with a required note
-- admin_void_voucher          issued -> void
-- admin_mark_voucher_redeemed issued/void -> redeemed
-- =========================================================

-- p_card: same keys as save_owner_loyalty_card, plus "enabled".
-- p_shop_ids is the full cafe list. Cafes already on the card may
-- stay even if no longer approved; new ones must be approved.
create or replace function public.admin_save_loyalty_card(
  p_card jsonb,
  p_rewards jsonb,
  p_shop_ids uuid[],
  p_force boolean default false
)
returns public.loyalty_cards
language plpgsql
security definer
set search_path = public
as $$
declare
  v_card_id uuid;
  requested uuid[];
  saved public.loyalty_cards;
  was_new boolean;
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;

  if p_card is not null and nullif(p_card ->> 'id', '') is not null then
    begin
      v_card_id := (p_card ->> 'id')::uuid;
    exception when others then
      raise exception 'Card was not found';
    end;
  end if;
  was_new := v_card_id is null;

  select array(
    select distinct sid from unnest(coalesce(p_shop_ids, '{}'::uuid[])) as sid where sid is not null
  ) into requested;
  if coalesce(cardinality(requested), 0) = 0 then
    raise exception 'Choose at least one cafe.';
  end if;
  if cardinality(requested) > 2000 then
    raise exception 'Choose at most 2000 cafes.';
  end if;
  if exists (
    select 1
    from unnest(requested) as sid
    left join public.shops s on s.id = sid
    where (s.id is null or s.status <> 'approved')
      and not exists (
        select 1 from public.loyalty_card_shops cs
        where cs.card_id = v_card_id
          and cs.shop_id = sid
      )
  ) then
    raise exception 'Only approved cafes can be added to a stamp card.';
  end if;

  perform set_config('app.loyalty_rpc', 'on', true);
  perform set_config('app.loyalty_force', case when coalesce(p_force, false) then 'on' else 'off' end, true);

  saved := public.loyalty_save_card_core(p_card, p_rewards, requested, null, null, true);

  perform set_config('app.loyalty_force', 'off', true);

  perform public.admin_write_audit(
    case when was_new then 'loyalty_card.create' else 'loyalty_card.update' end,
    'loyalty_card',
    saved.id::text,
    jsonb_build_object(
      'name', saved.name,
      'shop_count', cardinality(requested),
      'forced', coalesce(p_force, false),
      'enabled', saved.enabled
    )
  );

  return saved;
end;
$$;

comment on function public.admin_save_loyalty_card(jsonb, jsonb, uuid[], boolean) is
  'Admin create/update of any stamp card. p_force lifts the lock rule for this call. Audited.';

-- Hard delete. Cascades enrollments, ledger, and vouchers. The UI
-- shows the customer count first; the return value repeats it.
create or replace function public.admin_delete_loyalty_card(p_card_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  doomed public.loyalty_cards;
  customer_count integer;
  enrollment_count integer;
  open_vouchers integer;
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;

  select * into doomed from public.loyalty_cards where id = p_card_id for update;
  if doomed.id is null then
    raise exception 'Card was not found';
  end if;

  select count(distinct customer_id), count(*)
    into customer_count, enrollment_count
  from public.loyalty_enrollments
  where card_id = p_card_id;

  select count(*)
    into open_vouchers
  from public.loyalty_vouchers v
  join public.loyalty_enrollments e on e.id = v.enrollment_id
  where e.card_id = p_card_id
    and v.status = 'issued'
    and v.expires_at > now();

  perform set_config('app.loyalty_rpc', 'on', true);
  perform set_config('app.loyalty_force', 'on', true);

  delete from public.loyalty_cards where id = p_card_id;

  perform set_config('app.loyalty_force', 'off', true);

  perform public.admin_write_audit(
    'loyalty_card.delete',
    'loyalty_card',
    p_card_id::text,
    jsonb_build_object(
      'name', doomed.name,
      'customers', customer_count,
      'enrollments', enrollment_count,
      'open_vouchers', open_vouchers
    )
  );

  return jsonb_build_object(
    'deleted', true,
    'card_id', p_card_id,
    'customers', customer_count,
    'enrollments', enrollment_count,
    'open_vouchers', open_vouchers
  );
end;
$$;

-- Active enrollments only. Positive deltas issue vouchers for
-- rewards crossed and complete the card when it fills; negative
-- deltas leave issued vouchers alone (void them separately).
create or replace function public.admin_adjust_stamps(
  p_enrollment_id uuid,
  p_delta integer,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  note text := btrim(regexp_replace(coalesce(p_note, ''), '\s+', ' ', 'g'));
  enr public.loyalty_enrollments;
  card public.loyalty_cards;
  event_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;
  if p_delta is null or p_delta = 0 or p_delta < -30 or p_delta > 30 then
    raise exception 'Adjust by 1 to 30 stamps, up or down.';
  end if;
  if char_length(note) < 3 or char_length(note) > 280 then
    raise exception 'Add a reason of 3 to 280 characters.';
  end if;
  if p_enrollment_id is null then
    raise exception 'Customer card was not found';
  end if;

  perform set_config('app.loyalty_rpc', 'on', true);
  perform public.loyalty_lock_enrollment(p_enrollment_id);

  select * into enr from public.loyalty_enrollments where id = p_enrollment_id for update;
  if enr.id is null then
    raise exception 'Customer card was not found';
  end if;
  if enr.status <> 'active' then
    raise exception 'Only an active card can be adjusted.';
  end if;
  select * into card from public.loyalty_cards where id = enr.card_id;
  if enr.stamps + p_delta < 0 or enr.stamps + p_delta > card.total_stamps then
    raise exception 'Stamps must stay between 0 and %.', card.total_stamps;
  end if;

  event_id := public.loyalty_apply_delta(enr.id, p_delta, 'admin_adjust', null, null, note);

  perform public.admin_write_audit(
    'loyalty_enrollment.adjust',
    'loyalty_enrollment',
    enr.id::text,
    jsonb_build_object(
      'card_id', card.id,
      'delta', p_delta,
      'stamps_before', enr.stamps,
      'stamps_after', enr.stamps + p_delta,
      'note', note,
      'event_id', event_id
    )
  );

  return public.loyalty_stamp_result(event_id);
end;
$$;

create or replace function public.admin_void_voucher(p_voucher_id uuid, p_reason text)
returns public.loyalty_vouchers
language plpgsql
security definer
set search_path = public
as $$
declare
  reason text := btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g'));
  saved public.loyalty_vouchers;
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;
  if char_length(reason) < 3 or char_length(reason) > 280 then
    raise exception 'Add a reason of 3 to 280 characters.';
  end if;
  perform set_config('app.loyalty_rpc', 'on', true);

  update public.loyalty_vouchers
  set status = 'void',
      voided_at = now(),
      voided_by = auth.uid(),
      void_reason = reason
  where id = p_voucher_id
    and status = 'issued'
  returning * into saved;

  if saved.id is null then
    raise exception 'Voucher was not found or is no longer open.';
  end if;

  perform public.admin_write_audit(
    'loyalty_voucher.void',
    'loyalty_voucher',
    saved.id::text,
    jsonb_build_object('enrollment_id', saved.enrollment_id, 'title', saved.title_snapshot, 'reason', reason)
  );

  return saved;
end;
$$;

-- For a redemption the counter could not record (offline, broken
-- phone). Ignores expiry on purpose. p_shop_id, when given, must be
-- a cafe on the card.
create or replace function public.admin_mark_voucher_redeemed(
  p_voucher_id uuid,
  p_shop_id uuid default null
)
returns public.loyalty_vouchers
language plpgsql
security definer
set search_path = public
as $$
declare
  saved public.loyalty_vouchers;
  v_card_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;

  select e.card_id into v_card_id
  from public.loyalty_vouchers v
  join public.loyalty_enrollments e on e.id = v.enrollment_id
  where v.id = p_voucher_id;
  if v_card_id is null then
    raise exception 'Voucher was not found';
  end if;
  if p_shop_id is not null and not exists (
    select 1 from public.loyalty_card_shops cs
    where cs.card_id = v_card_id and cs.shop_id = p_shop_id
  ) then
    raise exception 'That cafe is not on this stamp card.';
  end if;
  perform set_config('app.loyalty_rpc', 'on', true);

  update public.loyalty_vouchers
  set status = 'redeemed',
      redeemed_at = now(),
      redeemed_by = auth.uid(),
      redeemed_shop_id = p_shop_id
  where id = p_voucher_id
    and status in ('issued', 'void')
  returning * into saved;

  if saved.id is null then
    raise exception 'This voucher was already redeemed.';
  end if;

  perform public.admin_write_audit(
    'loyalty_voucher.mark_redeemed',
    'loyalty_voucher',
    saved.id::text,
    jsonb_build_object('enrollment_id', saved.enrollment_id, 'title', saved.title_snapshot, 'shop_id', p_shop_id)
  );

  return saved;
end;
$$;

-- --- Privileges ---
revoke all on function public.admin_save_loyalty_card(jsonb, jsonb, uuid[], boolean) from public, anon;
revoke all on function public.admin_delete_loyalty_card(uuid) from public, anon;
revoke all on function public.admin_adjust_stamps(uuid, integer, text) from public, anon;
revoke all on function public.admin_void_voucher(uuid, text) from public, anon;
revoke all on function public.admin_mark_voucher_redeemed(uuid, uuid) from public, anon;

grant execute on function public.admin_save_loyalty_card(jsonb, jsonb, uuid[], boolean) to authenticated;
grant execute on function public.admin_delete_loyalty_card(uuid) to authenticated;
grant execute on function public.admin_adjust_stamps(uuid, integer, text) to authenticated;
grant execute on function public.admin_void_voucher(uuid, text) to authenticated;
grant execute on function public.admin_mark_voucher_redeemed(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
