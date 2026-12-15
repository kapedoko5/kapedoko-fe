-- =========================================================
-- KapéDoko — Stamp card notifications (category: loyalty)
-- =========================================================
-- Run AFTER 20261212_loyalty_cards.sql (and, as always, after
-- 20261208_notifications.sql).
-- Safe to re-run. Adds one category, 'loyalty', to:
--   * notifications.category and notification_preferences.category
--     CHECK constraints
--   * the notify() allow-list
--   * get_notification_preferences() / set_notification_preference()
-- The three functions are re-created verbatim from
-- 20261208_notifications.sql with only the category lists
-- extended; signatures, behaviour, and grants are unchanged.
--
-- Loyalty types (in-app only, no email, no push):
--   loyalty.stamped          dedupe loyalty.stamped:<enrollment>:<10-min bucket>
--   loyalty.reward_unlocked  dedupe loyalty.reward:<voucher_id>
--   loyalty.voucher_redeemed dedupe loyalty.redeemed:<voucher_id>
-- The email webhook (20261208_notification_email_webhook.sql)
-- only forwards an explicit type allow-list, so none of these
-- are emailed.
-- =========================================================

alter table public.notifications drop constraint if exists notifications_category_known;
alter table public.notifications
  add constraint notifications_category_known
  check (category in ('submissions', 'claims', 'owner', 'moderation', 'staff', 'loyalty'));

alter table public.notification_preferences drop constraint if exists notification_preferences_category_known;
alter table public.notification_preferences
  add constraint notification_preferences_category_known
  check (category in ('submissions', 'claims', 'owner', 'moderation', 'staff', 'loyalty'));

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
     or p_category not in ('submissions', 'claims', 'owner', 'moderation', 'staff', 'loyalty') then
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
  from unnest(array['submissions', 'claims', 'owner', 'moderation', 'staff', 'loyalty']::text[])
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
  if clean_category not in ('submissions', 'claims', 'owner', 'moderation', 'staff', 'loyalty') then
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

revoke all on function public.notify(uuid, text, text, text, text, text, jsonb, text) from public, anon, authenticated;
revoke all on function public.get_notification_preferences() from public, anon;
revoke all on function public.set_notification_preference(text, boolean) from public, anon;
grant execute on function public.get_notification_preferences() to authenticated;
grant execute on function public.set_notification_preference(text, boolean) to authenticated;

notify pgrst, 'reload schema';
