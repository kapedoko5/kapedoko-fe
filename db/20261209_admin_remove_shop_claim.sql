-- =========================================================
-- KapéDoko — Admins remove a verified ownership (un-claim)
-- =========================================================
-- Run AFTER 20261208_notifications.sql (and
-- 20261208_notification_email_webhook.sql if you use it).
-- Safe to re-run. Additive: one new RPC, a wider
-- shop_claims.rejection_len check (280 -> 500), and a
-- create-or-replace of notifications_on_claim_change() that adds
-- one early return. No table, column, or row is dropped.
--
-- What removal does (the reverse of moderate_shop_claim /
-- admin_transfer_shop_ownership verifying a claim):
--   * Ownership lives only in shop_claims.status = 'verified'
--     (is_shop_owner, shop_has_verified_owner, shop_verified_owner
--     all read it). The claim row is kept for history and moves to
--     status 'rejected' with rejection_reason = the admin's reason,
--     reviewed_by = the admin, reviewed_at = now(). This is the same
--     state the transfer path leaves the previous owner in, so no
--     status check constraint changes.
--   * sync_cafe_owner_role(claimant) reverts 'cafe-owner' -> 'user'
--     when they have no other verified claim. It never touches
--     admin or auditor.
--   * One admin_audit_log row: action 'claim.remove'.
--   * One notification to the removed owner: 'ownership.removed'.
--
-- Single notification, never two:
--   The claim trigger reads verified -> rejected as
--   'ownership.transferred_away'. The RPC sets a transaction-local
--   flag (app.shop_claim_removal = <claim id>) and the replaced
--   trigger returns early for exactly that claim. As a second guard
--   the RPC writes its notification BEFORE the status update, using
--   the trigger's own event key (claim.decision:<claim id>:<epoch
--   reviewed_at>), so even an older trigger body would hit the
--   dedupe index and write nothing.
--
-- If 20261208_notifications.sql is ever re-run, re-run this file
-- after it (it would restore the trigger body without the early
-- return; the dedupe guard above still prevents a second row).
-- =========================================================

-- --- Removal reasons can be up to 500 characters ---
-- Widening only: every existing row (1..280) still passes.
alter table public.shop_claims drop constraint if exists shop_claims_rejection_len;
alter table public.shop_claims add constraint shop_claims_rejection_len
  check (rejection_reason is null or char_length(btrim(rejection_reason)) between 1 and 500);

-- --- Claim trigger: skip the transfer notification on removal ---
-- Body is 20261208_notifications.sql verbatim, plus the early
-- return marked "Removal".
create or replace function public.notifications_on_claim_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  shop_name text;
  claimant_name text;
  reason text;
  event_key text;
  meta jsonb;
begin
  begin
    -- Removal: admin_remove_shop_claim already wrote 'ownership.removed'.
    if TG_OP = 'UPDATE' then
      if old.status = 'verified'
         and new.status = 'rejected'
         and current_setting('app.shop_claim_removal', true) = new.id::text then
        return null;
      end if;
    end if;

    select coalesce(nullif(btrim(s.name), ''), 'this cafe')
    into shop_name
    from public.shops s
    where s.id = new.shop_id;
    shop_name := coalesce(shop_name, 'this cafe');

    event_key := 'claim.decision:' || new.id || ':'
      || floor(extract(epoch from coalesce(new.reviewed_at, now())))::bigint;
    meta := jsonb_build_object('claim_id', new.id, 'shop_id', new.shop_id, 'shop_name', shop_name);

    if TG_OP = 'INSERT' then
      if new.status = 'pending' then
        select nullif(btrim(p.display_name), '')
        into claimant_name
        from public.profiles p
        where p.id = new.claimant_id;

        perform public.notify_staff(
          array['admin'],
          'staff.new_claim',
          'New ownership claim: ' || shop_name,
          coalesce(claimant_name, 'A KapéDoko user') || ' says they run this cafe.',
          '/admin/claims',
          meta,
          'staff.new_claim:' || new.id
        );
      elsif new.status = 'verified' then
        -- Only admin_transfer_shop_ownership inserts verified claims.
        perform public.notify(
          new.claimant_id,
          'ownership.transferred_to',
          'owner',
          'You now manage ' || shop_name,
          'An admin assigned this cafe to your account. Open the owner desk to update it.',
          '/owner',
          meta,
          event_key
        );
      end if;
      return null;
    end if;

    if new.status is not distinct from old.status then
      return null;
    end if;

    if old.status = 'pending' and new.status = 'verified' then
      perform public.notify(
        new.claimant_id,
        'claim.verified',
        'claims',
        'You now manage ' || shop_name,
        'Your claim was verified. Open the owner desk to update hours, photos, and details.',
        '/owner',
        meta,
        event_key
      );
    elsif old.status = 'pending' and new.status = 'rejected' then
      reason := coalesce(nullif(btrim(new.rejection_reason), ''), 'We could not confirm you run this cafe.');
      perform public.notify(
        new.claimant_id,
        'claim.rejected',
        'claims',
        'Your claim for ' || shop_name || ' wasn''t approved',
        'Reason: ' || reason,
        '/app/cafes/' || new.shop_id,
        meta || jsonb_build_object('reason', reason),
        event_key
      );
    elsif old.status = 'verified' and new.status = 'rejected' then
      perform public.notify(
        new.claimant_id,
        'ownership.transferred_away',
        'owner',
        'You no longer manage ' || shop_name,
        'An admin moved this cafe to another account. Contact us if this looks wrong.',
        '/app/cafes/' || new.shop_id,
        meta,
        event_key
      );
    elsif old.status = 'rejected' and new.status = 'verified' then
      perform public.notify(
        new.claimant_id,
        'ownership.transferred_to',
        'owner',
        'You now manage ' || shop_name,
        'An admin assigned this cafe to your account. Open the owner desk to update it.',
        '/owner',
        meta,
        event_key
      );
    end if;
  exception when others then
    raise warning 'notifications_on_claim_change skipped for claim %: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

-- --- Admin RPC ---
create or replace function public.admin_remove_shop_claim(
  p_claim_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  clean_reason text := btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g'));
  decided_at timestamptz := now();
  claim public.shop_claims;
  updated public.shop_claims;
  shop_label text;
  role_after text;
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;
  if p_claim_id is null then
    raise exception 'Claim was not found';
  end if;
  if char_length(clean_reason) < 3 or char_length(clean_reason) > 500 then
    raise exception 'Add a reason for removing this owner in 3 to 500 characters.';
  end if;

  -- Lock the row so a concurrent transfer or removal cannot race.
  select *
  into claim
  from public.shop_claims
  where id = p_claim_id
  for update;

  if claim.id is null then
    raise exception 'Claim was not found';
  end if;
  if claim.status <> 'verified' then
    raise exception 'Only a verified owner can be removed. This claim is %.', claim.status;
  end if;

  select nullif(btrim(s.name), '')
  into shop_label
  from public.shops s
  where s.id = claim.shop_id;

  -- Notify first, keyed like the claim trigger (same now() as
  -- reviewed_at below), so any transfer notice dedupes to nothing.
  -- A notification bug never blocks the removal.
  begin
    perform public.notify(
      claim.claimant_id,
      'ownership.removed',
      'owner',
      coalesce(shop_label, 'This cafe') || ' is no longer on your account',
      'An admin removed your ownership. Reason: ' || clean_reason,
      '/app/profile',
      jsonb_build_object(
        'claim_id', claim.id,
        'shop_id', claim.shop_id,
        'shop_name', coalesce(shop_label, 'This cafe'),
        'reason', clean_reason
      ),
      'claim.decision:' || claim.id || ':'
        || floor(extract(epoch from decided_at))::bigint
    );
  exception when others then
    raise warning 'admin_remove_shop_claim notification skipped for claim %: %', claim.id, sqlerrm;
  end;

  perform set_config('app.shop_claim_removal', claim.id::text, true);

  update public.shop_claims
  set
    status = 'rejected',
    rejection_reason = clean_reason,
    reviewed_by = auth.uid(),
    reviewed_at = decided_at,
    updated_at = decided_at
  where id = claim.id
    and status = 'verified'
  returning * into updated;

  perform set_config('app.shop_claim_removal', '', true);

  if updated.id is null then
    raise exception 'Could not remove this owner. Refresh and try again.';
  end if;

  perform public.sync_cafe_owner_role(updated.claimant_id);
  select role::text into role_after from public.profiles where id = updated.claimant_id;

  perform public.admin_write_audit(
    'claim.remove',
    'shop_claim',
    updated.id::text,
    jsonb_build_object(
      'shop_id', updated.shop_id,
      'shop_name', shop_label,
      'claimant_id', updated.claimant_id,
      'reason', clean_reason,
      'claimant_role', role_after
    )
  );
end;
$$;

comment on function public.admin_remove_shop_claim(uuid, text) is
  'Admin only. Un-claims a cafe: the verified claim becomes rejected with the reason, the claimant reverts to user when they manage no other cafe, and they get one ownership.removed notification.';

-- --- Privileges ---
revoke all on function public.notifications_on_claim_change() from public, anon, authenticated;
revoke all on function public.admin_remove_shop_claim(uuid, text) from public, anon;
grant execute on function public.admin_remove_shop_claim(uuid, text) to authenticated;

notify pgrst, 'reload schema';
