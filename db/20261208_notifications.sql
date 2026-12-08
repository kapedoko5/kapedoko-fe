-- =========================================================
-- KapéDoko — In-app notifications (no push, no email)
-- =========================================================
-- Run AFTER 20261128_shop_traffic_retention.sql.
-- Safe to re-run. Additive only: two new tables, new functions,
-- and AFTER triggers on shops, shop_claims, content_reports,
-- reviews, and shop_amenity_verifications. No existing function,
-- policy, or column is changed.
--
-- The backend writes every title and body. Clients only read
-- their own rows (RLS) and call the RPCs below. Nothing can
-- insert a notification except security definer code here.
--
-- Every trigger swallows its own errors (raise warning), so a
-- notification bug can never block moderation, claims, or
-- submissions.
--
-- Categories: submissions | claims | owner | moderation | staff
--
-- Dedupe keys name the EVENT, not the type, so the triggers and
-- the backfill at the bottom agree and re-runs never duplicate:
--   shop.review:<shop_id>:<epoch reviewed_at>      cafe.approved / cafe.rejected
--   claim.decision:<claim_id>:<epoch reviewed_at>  claim.* / ownership.*
--   amenity_proof.decision:<verification_id>       owner.amenity_proof_*
--   shop.name_review:<shop_id>:<epoch updated_at>  owner.name_change_*
--   review.hidden:<review_id>:<epoch moderated_at> review.hidden
--   report.resolved:<report_id>                    report.resolved
--   staff.<kind>:<entity id>[...]                  staff.*
--
-- Retention: purge_old_notifications() deletes rows older than
-- 90 days. Scheduled daily with pg_cron when the extension is
-- already installed (20261128 installs it); otherwise a notice
-- says to run it from another scheduler.
-- =========================================================

-- --- Tables ---
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users (id) on delete cascade,
  type text not null,
  category text not null,
  title text not null,
  body text not null,
  link text,
  meta jsonb not null default '{}'::jsonb,
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.notifications is
  'In-app notifications. Written only by security definer triggers and public.notify(); clients read their own rows.';

alter table public.notifications drop constraint if exists notifications_category_known;
alter table public.notifications
  add constraint notifications_category_known
  check (category in ('submissions', 'claims', 'owner', 'moderation', 'staff'));

alter table public.notifications drop constraint if exists notifications_type_len;
alter table public.notifications
  add constraint notifications_type_len
  check (char_length(type) between 1 and 64);

alter table public.notifications drop constraint if exists notifications_text_present;
alter table public.notifications
  add constraint notifications_text_present
  check (char_length(btrim(title)) > 0 and char_length(btrim(body)) > 0);

create index if not exists notifications_recipient_created_idx
  on public.notifications (recipient_id, created_at desc);

create index if not exists notifications_recipient_unread_idx
  on public.notifications (recipient_id, created_at desc)
  where read_at is null;

create unique index if not exists notifications_recipient_dedupe_uidx
  on public.notifications (recipient_id, dedupe_key)
  where dedupe_key is not null;

create index if not exists notifications_created_idx
  on public.notifications (created_at);

alter table public.notifications enable row level security;

drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own
  on public.notifications
  for select
  to authenticated
  using (recipient_id = (select auth.uid()));

-- Supabase grants new tables to anon/authenticated by default.
-- Strip that, then allow read only. Writes go through RPCs.
revoke all on public.notifications from public, anon, authenticated;
grant select on public.notifications to authenticated;

create table if not exists public.notification_preferences (
  user_id uuid not null references auth.users (id) on delete cascade,
  category text not null,
  muted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, category)
);

comment on table public.notification_preferences is
  'Per-category mute switches. Missing row = not muted.';

alter table public.notification_preferences drop constraint if exists notification_preferences_category_known;
alter table public.notification_preferences
  add constraint notification_preferences_category_known
  check (category in ('submissions', 'claims', 'owner', 'moderation', 'staff'));

alter table public.notification_preferences enable row level security;

drop policy if exists notification_preferences_select_own on public.notification_preferences;
create policy notification_preferences_select_own
  on public.notification_preferences
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists notification_preferences_insert_own on public.notification_preferences;
create policy notification_preferences_insert_own
  on public.notification_preferences
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists notification_preferences_update_own on public.notification_preferences;
create policy notification_preferences_update_own
  on public.notification_preferences
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists notification_preferences_delete_own on public.notification_preferences;
create policy notification_preferences_delete_own
  on public.notification_preferences
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.notification_preferences from public, anon, authenticated;
grant select, insert, update, delete on public.notification_preferences to authenticated;

-- --- Realtime (INSERT events, filtered by recipient_id, RLS applies) ---
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise notice 'supabase_realtime publication not found. Enable Realtime for public.notifications in the dashboard.';
    return;
  end if;
  if exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'notifications'
  ) then
    return;
  end if;
  execute 'alter publication supabase_realtime add table public.notifications';
exception when others then
  raise notice 'Could not add public.notifications to supabase_realtime (%). Add it from Database > Replication.', sqlerrm;
end;
$$;

-- --- Internal writers (never callable by API roles) ---
create or replace function public.notify(
  p_recipient uuid,
  p_type text,
  p_category text,
  p_title text,
  p_body text,
  p_link text default null,
  p_meta jsonb default '{}'::jsonb,
  p_dedupe_key text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  clean_title text := left(btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g')), 160);
  clean_body text := left(btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g')), 600);
  created_id uuid;
begin
  if p_recipient is null then
    return null;
  end if;
  if p_category is null
     or p_category not in ('submissions', 'claims', 'owner', 'moderation', 'staff') then
    raise exception 'Unknown notification category: %', p_category;
  end if;
  if nullif(btrim(coalesce(p_type, '')), '') is null then
    raise exception 'Notification type is required';
  end if;
  if clean_title = '' or clean_body = '' then
    raise exception 'Notification title and body are required';
  end if;

  if exists (
    select 1
    from public.notification_preferences
    where user_id = p_recipient
      and category = p_category
      and muted
  ) then
    return null;
  end if;

  -- Recipient may be a stale id (deleted account); skip instead of FK error.
  if not exists (select 1 from auth.users where id = p_recipient) then
    return null;
  end if;

  insert into public.notifications (
    recipient_id,
    type,
    category,
    title,
    body,
    link,
    meta,
    dedupe_key
  )
  values (
    p_recipient,
    btrim(p_type),
    p_category,
    clean_title,
    clean_body,
    nullif(btrim(coalesce(p_link, '')), ''),
    coalesce(p_meta, '{}'::jsonb),
    nullif(btrim(coalesce(p_dedupe_key, '')), '')
  )
  on conflict (recipient_id, dedupe_key) where dedupe_key is not null
  do nothing
  returning id into created_id;

  return created_id;
end;
$$;

comment on function public.notify(uuid, text, text, text, text, text, jsonb, text) is
  'Internal. Writes one notification unless the recipient is null, unknown, or muted the category. Dedupe conflicts are ignored.';

-- Fans out one staff notification. p_roles: 'admin' and/or 'auditor'.
-- The acting user (auth.uid()) is skipped.
create or replace function public.notify_staff(
  p_roles text[],
  p_type text,
  p_title text,
  p_body text,
  p_link text default null,
  p_meta jsonb default '{}'::jsonb,
  p_dedupe_key text default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  staff_id uuid;
  sent integer := 0;
begin
  for staff_id in
    select p.id
    from public.profiles p
    where p.role::text = any (coalesce(p_roles, '{}'::text[]))
      and p.id is distinct from auth.uid()
  loop
    if public.notify(
      staff_id, p_type, 'staff', p_title, p_body, p_link, p_meta, p_dedupe_key
    ) is not null then
      sent := sent + 1;
    end if;
  end loop;
  return sent;
end;
$$;

comment on function public.notify_staff(text[], text, text, text, text, jsonb, text) is
  'Internal. Sends a staff-category notification to every profile with one of the given roles, except the actor.';

-- --- Client RPCs ---
create or replace function public.list_my_notifications(
  p_before timestamptz default null,
  p_limit integer default 30
)
returns setof public.notifications
language sql
stable
security definer
set search_path = public
as $$
  select n.*
  from public.notifications n
  where n.recipient_id = auth.uid()
    and (p_before is null or n.created_at < p_before)
  order by n.created_at desc, n.id desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100);
$$;

create or replace function public.unread_notification_count()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer
  from public.notifications n
  where n.recipient_id = auth.uid()
    and n.read_at is null;
$$;

create or replace function public.mark_notifications_read(
  p_ids uuid[] default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Sign in to update notifications.';
  end if;
  if p_ids is not null and cardinality(p_ids) = 0 then
    return;
  end if;

  update public.notifications
  set read_at = now()
  where recipient_id = uid
    and read_at is null
    and (p_ids is null or id = any (p_ids));
end;
$$;

create or replace function public.get_notification_preferences()
returns table (
  category text,
  muted boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select c.cat, coalesce(np.muted, false)
  from unnest(array['submissions', 'claims', 'owner', 'moderation', 'staff']::text[])
    with ordinality as c (cat, ord)
  left join public.notification_preferences np
    on np.user_id = auth.uid()
   and np.category = c.cat
  order by c.ord;
$$;

create or replace function public.set_notification_preference(
  p_category text,
  p_muted boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  clean_category text := lower(btrim(coalesce(p_category, '')));
begin
  if uid is null then
    raise exception 'Sign in to change notification settings.';
  end if;
  if clean_category not in ('submissions', 'claims', 'owner', 'moderation', 'staff') then
    raise exception 'Unknown notification category';
  end if;
  if p_muted is null then
    raise exception 'Choose whether to mute this category.';
  end if;

  insert into public.notification_preferences (user_id, category, muted, updated_at)
  values (uid, clean_category, p_muted, now())
  on conflict (user_id, category)
  do update set muted = excluded.muted, updated_at = now();
end;
$$;

-- --- Retention ---
create or replace function public.purge_old_notifications(
  p_days integer default 90
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  removed bigint;
begin
  if p_days is null or p_days < 7 then
    raise exception 'Keep notifications for at least 7 days';
  end if;

  delete from public.notifications
  where created_at < now() - make_interval(days => p_days);
  get diagnostics removed = row_count;
  return removed;
end;
$$;

comment on function public.purge_old_notifications(integer) is
  'Delete notifications older than p_days (default 90). Run by pg_cron; not callable by API roles.';

-- --- Triggers: cafes (submissions, name changes) ---
create or replace function public.notifications_on_shop_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  shop_name text;
  submitter_name text;
  reason text;
  owner_uid uuid;
  accepted boolean;
  proposed text;
begin
  begin
    shop_name := coalesce(nullif(btrim(new.name), ''), 'Your cafe');

    if TG_OP = 'INSERT' then
      -- Only user submissions reach staff. Admin creates, CSV / OSM
      -- imports, and SQL-editor seeds are source <> 'user' or hidden.
      if new.source = 'user'
         and new.status::text = 'pending'
         and not public.admin_catalog_import_enabled() then
        select nullif(btrim(p.display_name), '')
        into submitter_name
        from public.profiles p
        where p.id = new.submitted_by;

        perform public.notify_staff(
          array['admin'],
          'staff.new_submission',
          'New cafe to review: ' || shop_name,
          'Submitted by ' || coalesce(submitter_name, 'a KapéDoko user')
            || coalesce('. ' || nullif(btrim(new.address), ''), '') || '.',
          '/admin/requests',
          jsonb_build_object('shop_id', new.id, 'shop_name', new.name),
          'staff.new_submission:' || new.id
        );
      end if;
      return null;
    end if;

    -- Submission decided (pending → approved / rejected). User listings only.
    if new.status is distinct from old.status
       and old.status::text = 'pending'
       and new.status::text in ('approved', 'rejected')
       and new.source = 'user'
       and new.submitted_by is not null then
      if new.status::text = 'approved' then
        perform public.notify(
          new.submitted_by,
          'cafe.approved',
          'submissions',
          shop_name || ' is live!',
          'Thanks for adding it. It now shows on Home and the Map.',
          '/app/cafes/' || new.id,
          jsonb_build_object('shop_id', new.id, 'shop_name', new.name),
          'shop.review:' || new.id || ':'
            || floor(extract(epoch from coalesce(new.reviewed_at, now())))::bigint
        );
      else
        reason := coalesce(nullif(btrim(new.rejection_reason), ''), 'Does not meet listing standards');
        perform public.notify(
          new.submitted_by,
          'cafe.rejected',
          'submissions',
          shop_name || ' wasn''t approved',
          'Reason: ' || reason,
          '/app/profile',
          jsonb_build_object('shop_id', new.id, 'shop_name', new.name, 'reason', reason),
          'shop.review:' || new.id || ':'
            || floor(extract(epoch from coalesce(new.reviewed_at, now())))::bigint
        );
      end if;
    end if;

    if new.pending_name is distinct from old.pending_name then
      if new.pending_name is not null then
        -- Owner proposed (or changed) a name: tell admins.
        perform public.notify_staff(
          array['admin'],
          'staff.name_change_pending',
          'Name change to review: ' || coalesce(nullif(btrim(old.name), ''), shop_name),
          coalesce(nullif(btrim(new.name), ''), 'This cafe') || ' → ' || btrim(new.pending_name),
          '/admin/cafes',
          jsonb_build_object(
            'shop_id', new.id,
            'shop_name', new.name,
            'proposed_name', new.pending_name
          ),
          'staff.name_change_pending:' || new.id || ':'
            || floor(extract(epoch from coalesce(new.updated_at, now())))::bigint
        );
      elsif old.pending_name is not null and public.is_admin() then
        -- An admin cleared the proposal. Owner withdrawals (non-admin) stay silent.
        proposed := btrim(old.pending_name);
        accepted := lower(btrim(coalesce(new.name, ''))) = lower(proposed);

        for owner_uid in
          select distinct c.claimant_id
          from public.shop_claims c
          where c.shop_id = new.id
            and c.status = 'verified'
        loop
          if accepted then
            perform public.notify(
              owner_uid,
              'owner.name_change_accepted',
              'owner',
              'Your cafe is now ' || shop_name,
              'We approved the name change from '
                || coalesce(nullif(btrim(old.name), ''), 'the old name') || '.',
              '/owner/cafes/' || new.id,
              jsonb_build_object(
                'shop_id', new.id,
                'shop_name', new.name,
                'previous_name', old.name
              ),
              'shop.name_review:' || new.id || ':'
                || floor(extract(epoch from coalesce(new.updated_at, now())))::bigint
            );
          else
            perform public.notify(
              owner_uid,
              'owner.name_change_rejected',
              'owner',
              'Name change for ' || shop_name || ' wasn''t approved',
              proposed || ' wasn''t approved. The listing stays as ' || shop_name || '.',
              '/owner/cafes/' || new.id,
              jsonb_build_object(
                'shop_id', new.id,
                'shop_name', new.name,
                'proposed_name', proposed
              ),
              'shop.name_review:' || new.id || ':'
                || floor(extract(epoch from coalesce(new.updated_at, now())))::bigint
            );
          end if;
        end loop;
      end if;
    end if;
  exception when others then
    raise warning 'notifications_on_shop_change skipped for shop %: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

drop trigger if exists notifications_shops_after_insert on public.shops;
create trigger notifications_shops_after_insert
  after insert on public.shops
  for each row
  when (new.source = 'user')
  execute procedure public.notifications_on_shop_change();

drop trigger if exists notifications_shops_after_update on public.shops;
create trigger notifications_shops_after_update
  after update of status, pending_name on public.shops
  for each row
  when (
    old.status is distinct from new.status
    or old.pending_name is distinct from new.pending_name
  )
  execute procedure public.notifications_on_shop_change();

-- --- Triggers: ownership claims ---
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

drop trigger if exists notifications_shop_claims_after_write on public.shop_claims;
create trigger notifications_shop_claims_after_write
  after insert or update of status on public.shop_claims
  for each row
  execute procedure public.notifications_on_claim_change();

-- --- Triggers: owner amenity proof ---
create or replace function public.notifications_on_amenity_proof_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  shop_name text;
  reason text;
  meta jsonb;
begin
  begin
    select coalesce(nullif(btrim(s.name), ''), 'your cafe')
    into shop_name
    from public.shops s
    where s.id = new.shop_id;
    shop_name := coalesce(shop_name, 'your cafe');
    meta := jsonb_build_object('verification_id', new.id, 'shop_id', new.shop_id, 'shop_name', shop_name);

    if TG_OP = 'INSERT' then
      if new.status = 'pending' then
        perform public.notify_staff(
          array['admin', 'auditor'],
          'staff.new_amenity_proof',
          'Amenity proof to review: ' || shop_name,
          'The owner sent proof for '
            || array_to_string(array_remove(array[
                 case when new.include_wifi then 'WiFi' end,
                 case when new.include_seating then 'seating' end,
                 case when new.include_outlets then 'outlets' end,
                 case when new.include_payment then 'payments' end
               ], null), ', ')
            || '.',
          '/admin/verifications/' || new.id,
          meta,
          'staff.new_amenity_proof:' || new.id
        );
      end if;
      return null;
    end if;

    if new.status is not distinct from old.status or old.status <> 'pending' then
      return null;
    end if;

    if new.status = 'approved' then
      perform public.notify(
        new.owner_id,
        'owner.amenity_proof_approved',
        'owner',
        'Amenity proof approved for ' || shop_name,
        'Your verified details now show on the cafe page.',
        '/owner/cafes/' || new.shop_id,
        meta,
        'amenity_proof.decision:' || new.id
      );
    elsif new.status = 'rejected' then
      reason := coalesce(nullif(btrim(new.rejection_reason), ''), 'The proof was not clear enough.');
      perform public.notify(
        new.owner_id,
        'owner.amenity_proof_rejected',
        'owner',
        'Amenity proof for ' || shop_name || ' wasn''t approved',
        'Reason: ' || reason,
        '/owner/cafes/' || new.shop_id || '/verify',
        meta || jsonb_build_object('reason', reason),
        'amenity_proof.decision:' || new.id
      );
    end if;
  exception when others then
    raise warning 'notifications_on_amenity_proof_change skipped for proof %: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

drop trigger if exists notifications_amenity_proofs_after_write on public.shop_amenity_verifications;
create trigger notifications_amenity_proofs_after_write
  after insert or update of status on public.shop_amenity_verifications
  for each row
  execute procedure public.notifications_on_amenity_proof_change();

-- --- Triggers: reports (staff queue + reporter outcome) ---
create or replace function public.notifications_on_report_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_shop uuid;
  shop_name text;
  target_label text;
  meta jsonb;
begin
  begin
    target_shop := new.shop_id;
    if target_shop is null and new.review_id is not null then
      select r.shop_id into target_shop from public.reviews r where r.id = new.review_id;
    end if;

    select coalesce(nullif(btrim(s.name), ''), 'a cafe')
    into shop_name
    from public.shops s
    where s.id = target_shop;
    shop_name := coalesce(shop_name, 'a cafe');

    target_label := case new.target_type
      when 'review' then 'review'
      when 'shop_photo' then 'cafe photo'
      when 'shop_owner' then 'cafe owner'
      else 'content'
    end;

    meta := jsonb_build_object(
      'report_id', new.id,
      'target_type', new.target_type,
      'review_id', new.review_id,
      'shop_id', target_shop,
      'shop_name', shop_name
    );

    if TG_OP = 'INSERT' then
      if new.status = 'open' then
        perform public.notify_staff(
          array['admin'],
          'staff.new_report',
          'New ' || target_label || ' report: ' || shop_name,
          coalesce('Reason: ' || nullif(btrim(new.reason), ''), 'No reason given.'),
          '/admin/moderation',
          meta,
          'staff.new_report:' || new.id
        );
      end if;
      return null;
    end if;

    if old.status = 'open' and new.status in ('hidden', 'dismissed') then
      if new.status = 'hidden' then
        perform public.notify(
          new.reporter_id,
          'report.resolved',
          'moderation',
          'Thanks, we took action on your report',
          'We reviewed the ' || target_label || ' you reported at ' || shop_name || ' and took it down.',
          case when target_shop is not null then '/app/cafes/' || target_shop end,
          meta || jsonb_build_object('outcome', 'hidden'),
          'report.resolved:' || new.id
        );
      else
        perform public.notify(
          new.reporter_id,
          'report.resolved',
          'moderation',
          'We reviewed your report',
          'We looked at the ' || target_label || ' you reported at ' || shop_name
            || ' and left it up for now. Thanks for flagging it.',
          case when target_shop is not null then '/app/cafes/' || target_shop end,
          meta || jsonb_build_object('outcome', 'dismissed'),
          'report.resolved:' || new.id
        );
      end if;
    end if;
  exception when others then
    raise warning 'notifications_on_report_change skipped for report %: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

drop trigger if exists notifications_content_reports_after_write on public.content_reports;
create trigger notifications_content_reports_after_write
  after insert or update of status on public.content_reports
  for each row
  execute procedure public.notifications_on_report_change();

-- --- Triggers: hidden reviews (author) ---
create or replace function public.notifications_on_review_hidden()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  shop_name text;
begin
  begin
    if new.user_id is null or new.user_id is not distinct from auth.uid() then
      return null;
    end if;

    select coalesce(nullif(btrim(s.name), ''), 'a cafe')
    into shop_name
    from public.shops s
    where s.id = new.shop_id;
    shop_name := coalesce(shop_name, 'a cafe');

    perform public.notify(
      new.user_id,
      'review.hidden',
      'moderation',
      'Your review of ' || shop_name || ' was hidden',
      'It was reported and did not meet our community guidelines, so it no longer shows on the cafe page.',
      '/app/cafes/' || new.shop_id,
      jsonb_build_object('review_id', new.id, 'shop_id', new.shop_id, 'shop_name', shop_name),
      'review.hidden:' || new.id || ':'
        || floor(extract(epoch from coalesce(new.moderated_at, now())))::bigint
    );
  exception when others then
    raise warning 'notifications_on_review_hidden skipped for review %: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

drop trigger if exists notifications_reviews_after_hide on public.reviews;
create trigger notifications_reviews_after_hide
  after update of moderation_outcome on public.reviews
  for each row
  when (
    new.moderation_outcome = 'hidden'
    and old.moderation_outcome is distinct from 'hidden'
  )
  execute procedure public.notifications_on_review_hidden();

-- --- Privileges ---
revoke all on function public.notify(uuid, text, text, text, text, text, jsonb, text) from public, anon, authenticated;
revoke all on function public.notify_staff(text[], text, text, text, text, jsonb, text) from public, anon, authenticated;
revoke all on function public.purge_old_notifications(integer) from public, anon, authenticated;
revoke all on function public.notifications_on_shop_change() from public, anon, authenticated;
revoke all on function public.notifications_on_claim_change() from public, anon, authenticated;
revoke all on function public.notifications_on_amenity_proof_change() from public, anon, authenticated;
revoke all on function public.notifications_on_report_change() from public, anon, authenticated;
revoke all on function public.notifications_on_review_hidden() from public, anon, authenticated;

revoke all on function public.list_my_notifications(timestamptz, integer) from public, anon;
revoke all on function public.unread_notification_count() from public, anon;
revoke all on function public.mark_notifications_read(uuid[]) from public, anon;
revoke all on function public.get_notification_preferences() from public, anon;
revoke all on function public.set_notification_preference(text, boolean) from public, anon;

grant execute on function public.list_my_notifications(timestamptz, integer) to authenticated;
grant execute on function public.unread_notification_count() to authenticated;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;
grant execute on function public.get_notification_preferences() to authenticated;
grant execute on function public.set_notification_preference(text, boolean) to authenticated;

-- --- Retention schedule (only if pg_cron is already installed) ---
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron is not installed. Schedule select public.purge_old_notifications() daily elsewhere.';
    return;
  end if;

  if exists (select 1 from cron.job where jobname = 'purge-old-notifications') then
    perform cron.unschedule('purge-old-notifications');
  end if;
  -- 03:47 Manila (19:47 UTC), clear of the 03:17 traffic purge.
  perform cron.schedule(
    'purge-old-notifications',
    '47 19 * * *',
    'select public.purge_old_notifications()'
  );
exception when others then
  raise notice 'Could not schedule the notification purge with pg_cron (%). Run select public.purge_old_notifications() daily elsewhere.', sqlerrm;
end;
$$;

-- =========================================================
-- Backfill: user-facing decisions since 2026-12-01 (Manila).
-- No staff types. created_at = the event time; read_at stays
-- null. Dedupe keys match the triggers above, so this block is
-- safe to re-run and never duplicates a trigger-made row.
-- Each section is isolated: a failure logs a warning and the
-- rest of the migration still commits.
-- =========================================================
do $$
declare
  -- Never older than the 90-day retention window, so a late re-run
  -- does not resurrect rows the purge already removed.
  cutoff constant timestamptz := greatest(
    timestamptz '2026-12-01 00:00:00+08',
    now() - interval '90 days'
  );
  added bigint;
begin
  -- Cafe submissions (source = 'user'), decided on reviewed_at.
  begin
    insert into public.notifications (
      recipient_id, type, category, title, body, link, meta, dedupe_key, created_at
    )
    select
      s.submitted_by,
      case when s.status::text = 'approved' then 'cafe.approved' else 'cafe.rejected' end,
      'submissions',
      left(
        case when s.status::text = 'approved'
          then coalesce(nullif(btrim(s.name), ''), 'Your cafe') || ' is live!'
          else coalesce(nullif(btrim(s.name), ''), 'Your cafe') || ' wasn''t approved'
        end, 160),
      left(
        case when s.status::text = 'approved'
          then 'Thanks for adding it. It now shows on Home and the Map.'
          else 'Reason: ' || coalesce(nullif(btrim(s.rejection_reason), ''), 'Does not meet listing standards')
        end, 600),
      case when s.status::text = 'approved' then '/app/cafes/' || s.id else '/app/profile' end,
      jsonb_strip_nulls(jsonb_build_object(
        'shop_id', s.id,
        'shop_name', s.name,
        'reason', case when s.status::text = 'rejected'
          then coalesce(nullif(btrim(s.rejection_reason), ''), 'Does not meet listing standards') end,
        'backfilled', true
      )),
      'shop.review:' || s.id || ':' || floor(extract(epoch from s.reviewed_at))::bigint,
      s.reviewed_at
    from public.shops s
    where s.source = 'user'
      and s.submitted_by is not null
      and s.status::text in ('approved', 'rejected')
      and s.reviewed_at >= cutoff
      and s.reviewed_at <= now()
      and exists (select 1 from auth.users u where u.id = s.submitted_by)
      and not exists (
        select 1 from public.notification_preferences np
        where np.user_id = s.submitted_by and np.category = 'submissions' and np.muted
      )
    on conflict (recipient_id, dedupe_key) where dedupe_key is not null do nothing;
    get diagnostics added = row_count;
    raise notice 'Backfilled % cafe decision notifications', added;
  exception when others then
    raise warning 'Cafe decision backfill skipped: %', sqlerrm;
  end;

  -- Claims and ownership transfers, decided on reviewed_at.
  begin
    insert into public.notifications (
      recipient_id, type, category, title, body, link, meta, dedupe_key, created_at
    )
    select
      x.claimant_id,
      x.kind,
      case when x.kind like 'ownership.%' then 'owner' else 'claims' end,
      left(case x.kind
        when 'claim.verified' then 'You now manage ' || x.shop_name
        when 'ownership.transferred_to' then 'You now manage ' || x.shop_name
        when 'ownership.transferred_away' then 'You no longer manage ' || x.shop_name
        else 'Your claim for ' || x.shop_name || ' wasn''t approved'
      end, 160),
      left(case x.kind
        when 'claim.verified' then 'Your claim was verified. Open the owner desk to update hours, photos, and details.'
        when 'ownership.transferred_to' then 'An admin assigned this cafe to your account. Open the owner desk to update it.'
        when 'ownership.transferred_away' then 'An admin moved this cafe to another account. Contact us if this looks wrong.'
        else 'Reason: ' || x.reason
      end, 600),
      case when x.kind in ('claim.verified', 'ownership.transferred_to')
        then '/owner'
        else '/app/cafes/' || x.shop_id
      end,
      jsonb_strip_nulls(jsonb_build_object(
        'claim_id', x.id,
        'shop_id', x.shop_id,
        'shop_name', x.shop_name,
        'reason', case when x.kind = 'claim.rejected' then x.reason end,
        'backfilled', true
      )),
      'claim.decision:' || x.id || ':' || floor(extract(epoch from x.reviewed_at))::bigint,
      x.reviewed_at
    from (
      select
        c.id,
        c.claimant_id,
        c.shop_id,
        c.reviewed_at,
        coalesce(nullif(btrim(s.name), ''), 'this cafe') as shop_name,
        coalesce(nullif(btrim(c.rejection_reason), ''), 'We could not confirm you run this cafe.') as reason,
        case
          when c.status = 'rejected'
               and c.rejection_reason = 'Ownership transferred to another account.'
            then 'ownership.transferred_away'
          when c.status = 'rejected'
            then 'claim.rejected'
          when c.evidence_note = 'Ownership transferred by an admin.'
               or exists (
                 select 1
                 from public.admin_audit_log a
                 where a.action = 'claim.transfer'
                   and a.entity_id = c.id::text
                   and a.created_at = c.reviewed_at
               )
            then 'ownership.transferred_to'
          else 'claim.verified'
        end as kind
      from public.shop_claims c
      left join public.shops s on s.id = c.shop_id
      where c.status in ('verified', 'rejected')
        and c.reviewed_at >= cutoff
        and c.reviewed_at <= now()
        and exists (select 1 from auth.users u where u.id = c.claimant_id)
    ) x
    where not exists (
      select 1 from public.notification_preferences np
      where np.user_id = x.claimant_id
        and np.category = case when x.kind like 'ownership.%' then 'owner' else 'claims' end
        and np.muted
    )
    on conflict (recipient_id, dedupe_key) where dedupe_key is not null do nothing;
    get diagnostics added = row_count;
    raise notice 'Backfilled % claim / ownership notifications', added;
  exception when others then
    raise warning 'Claim backfill skipped: %', sqlerrm;
  end;

  -- Owner amenity proof decisions, on reviewed_at.
  begin
    insert into public.notifications (
      recipient_id, type, category, title, body, link, meta, dedupe_key, created_at
    )
    select
      v.owner_id,
      case when v.status = 'approved' then 'owner.amenity_proof_approved' else 'owner.amenity_proof_rejected' end,
      'owner',
      left(case when v.status = 'approved'
        then 'Amenity proof approved for ' || coalesce(nullif(btrim(s.name), ''), 'your cafe')
        else 'Amenity proof for ' || coalesce(nullif(btrim(s.name), ''), 'your cafe') || ' wasn''t approved'
      end, 160),
      left(case when v.status = 'approved'
        then 'Your verified details now show on the cafe page.'
        else 'Reason: ' || coalesce(nullif(btrim(v.rejection_reason), ''), 'The proof was not clear enough.')
      end, 600),
      case when v.status = 'approved'
        then '/owner/cafes/' || v.shop_id
        else '/owner/cafes/' || v.shop_id || '/verify'
      end,
      jsonb_strip_nulls(jsonb_build_object(
        'verification_id', v.id,
        'shop_id', v.shop_id,
        'shop_name', coalesce(nullif(btrim(s.name), ''), 'your cafe'),
        'reason', case when v.status = 'rejected'
          then coalesce(nullif(btrim(v.rejection_reason), ''), 'The proof was not clear enough.') end,
        'backfilled', true
      )),
      'amenity_proof.decision:' || v.id,
      v.reviewed_at
    from public.shop_amenity_verifications v
    left join public.shops s on s.id = v.shop_id
    where v.status in ('approved', 'rejected')
      and v.reviewed_at >= cutoff
      and v.reviewed_at <= now()
      and exists (select 1 from auth.users u where u.id = v.owner_id)
      and not exists (
        select 1 from public.notification_preferences np
        where np.user_id = v.owner_id and np.category = 'owner' and np.muted
      )
    on conflict (recipient_id, dedupe_key) where dedupe_key is not null do nothing;
    get diagnostics added = row_count;
    raise notice 'Backfilled % amenity proof notifications', added;
  exception when others then
    raise warning 'Amenity proof backfill skipped: %', sqlerrm;
  end;

  -- Owner name changes. shops has no decision timestamp, so this
  -- reads review_owner_shop_name's audit rows (shop.name_accept /
  -- shop.name_reject). Recipients = current verified owners.
  begin
    insert into public.notifications (
      recipient_id, type, category, title, body, link, meta, dedupe_key, created_at
    )
    select
      c.claimant_id,
      case when a.action = 'shop.name_accept'
        then 'owner.name_change_accepted'
        else 'owner.name_change_rejected'
      end,
      'owner',
      left(case when a.action = 'shop.name_accept'
        then 'Your cafe is now ' || coalesce(nullif(btrim(a.metadata ->> 'name'), ''), 'renamed')
        else 'Name change for ' || coalesce(nullif(btrim(a.metadata ->> 'name'), ''), 'your cafe') || ' wasn''t approved'
      end, 160),
      left(case when a.action = 'shop.name_accept'
        then 'We approved your name change.'
        else coalesce(nullif(btrim(a.metadata ->> 'proposed'), ''), 'The new name')
          || ' wasn''t approved. The listing stays as '
          || coalesce(nullif(btrim(a.metadata ->> 'name'), ''), 'it is') || '.'
      end, 600),
      '/owner/cafes/' || a.entity_id,
      jsonb_strip_nulls(jsonb_build_object(
        'shop_id', a.entity_id,
        'shop_name', a.metadata ->> 'name',
        'proposed_name', a.metadata ->> 'proposed',
        'backfilled', true
      )),
      'shop.name_review:' || a.entity_id || ':' || floor(extract(epoch from a.created_at))::bigint,
      a.created_at
    from public.admin_audit_log a
    join public.shop_claims c
      on c.shop_id::text = a.entity_id
     and c.status = 'verified'
    where a.action in ('shop.name_accept', 'shop.name_reject')
      and a.entity_type = 'shop'
      and a.created_at >= cutoff
      and a.created_at <= now()
      and exists (select 1 from auth.users u where u.id = c.claimant_id)
      and not exists (
        select 1 from public.notification_preferences np
        where np.user_id = c.claimant_id and np.category = 'owner' and np.muted
      )
    on conflict (recipient_id, dedupe_key) where dedupe_key is not null do nothing;
    get diagnostics added = row_count;
    raise notice 'Backfilled % name change notifications', added;
  exception when others then
    raise warning 'Name change backfill skipped: %', sqlerrm;
  end;

  -- Hidden reviews, on moderated_at.
  begin
    insert into public.notifications (
      recipient_id, type, category, title, body, link, meta, dedupe_key, created_at
    )
    select
      r.user_id,
      'review.hidden',
      'moderation',
      left('Your review of ' || coalesce(nullif(btrim(s.name), ''), 'a cafe') || ' was hidden', 160),
      'It was reported and did not meet our community guidelines, so it no longer shows on the cafe page.',
      '/app/cafes/' || r.shop_id,
      jsonb_build_object(
        'review_id', r.id,
        'shop_id', r.shop_id,
        'shop_name', coalesce(nullif(btrim(s.name), ''), 'a cafe'),
        'backfilled', true
      ),
      'review.hidden:' || r.id || ':' || floor(extract(epoch from r.moderated_at))::bigint,
      r.moderated_at
    from public.reviews r
    left join public.shops s on s.id = r.shop_id
    where r.moderation_outcome = 'hidden'
      and r.moderated_at >= cutoff
      and r.moderated_at <= now()
      and exists (select 1 from auth.users u where u.id = r.user_id)
      and not exists (
        select 1 from public.notification_preferences np
        where np.user_id = r.user_id and np.category = 'moderation' and np.muted
      )
    on conflict (recipient_id, dedupe_key) where dedupe_key is not null do nothing;
    get diagnostics added = row_count;
    raise notice 'Backfilled % hidden review notifications', added;
  exception when others then
    raise warning 'Hidden review backfill skipped: %', sqlerrm;
  end;

  -- Resolved reports, on resolved_at.
  begin
    insert into public.notifications (
      recipient_id, type, category, title, body, link, meta, dedupe_key, created_at
    )
    select
      x.reporter_id,
      'report.resolved',
      'moderation',
      case when x.status = 'hidden'
        then 'Thanks, we took action on your report'
        else 'We reviewed your report'
      end,
      left(case when x.status = 'hidden'
        then 'We reviewed the ' || x.target_label || ' you reported at ' || x.shop_name || ' and took it down.'
        else 'We looked at the ' || x.target_label || ' you reported at ' || x.shop_name
          || ' and left it up for now. Thanks for flagging it.'
      end, 600),
      case when x.target_shop is not null then '/app/cafes/' || x.target_shop end,
      jsonb_build_object(
        'report_id', x.id,
        'target_type', x.target_type,
        'review_id', x.review_id,
        'shop_id', x.target_shop,
        'shop_name', x.shop_name,
        'outcome', x.status,
        'backfilled', true
      ),
      'report.resolved:' || x.id,
      x.resolved_at
    from (
      select
        cr.id,
        cr.reporter_id,
        cr.status,
        cr.target_type,
        cr.review_id,
        cr.resolved_at,
        coalesce(cr.shop_id, r.shop_id) as target_shop,
        coalesce(nullif(btrim(s.name), ''), 'a cafe') as shop_name,
        case cr.target_type
          when 'review' then 'review'
          when 'shop_photo' then 'cafe photo'
          when 'shop_owner' then 'cafe owner'
          else 'content'
        end as target_label
      from public.content_reports cr
      left join public.reviews r on r.id = cr.review_id
      left join public.shops s on s.id = coalesce(cr.shop_id, r.shop_id)
      where cr.status in ('hidden', 'dismissed')
        and cr.resolved_at >= cutoff
        and cr.resolved_at <= now()
        and exists (select 1 from auth.users u where u.id = cr.reporter_id)
        and not exists (
          select 1 from public.notification_preferences np
          where np.user_id = cr.reporter_id and np.category = 'moderation' and np.muted
        )
    ) x
    on conflict (recipient_id, dedupe_key) where dedupe_key is not null do nothing;
    get diagnostics added = row_count;
    raise notice 'Backfilled % report outcome notifications', added;
  exception when others then
    raise warning 'Report outcome backfill skipped: %', sqlerrm;
  end;
end;
$$;

notify pgrst, 'reload schema';
