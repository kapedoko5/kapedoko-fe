-- Calls the send-notification-email Edge Function after each notifications INSERT.
-- Apply AFTER db/20261208_notifications.sql. Idempotent. Alternative to creating the
-- Database Webhook in the dashboard: use one or the other, not both.
--
-- Before applying, store two Vault secrets (SQL editor, once):
--   select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/send-notification-email', 'notification_email_function_url');
--   select vault.create_secret('<same value as NOTIFICATION_WEBHOOK_SECRET>', 'notification_webhook_secret');

create extension if not exists pg_net with schema extensions;

create or replace function public.notify_email_on_notification_insert()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, vault
as $$
declare
  fn_url text;
  fn_secret text;
begin
  -- Only the types that get emailed; the function re-checks everything too.
  if new.type not in ('cafe.approved', 'cafe.rejected', 'claim.verified', 'claim.rejected', 'ownership.removed') then
    return new;
  end if;

  select decrypted_secret into fn_url from vault.decrypted_secrets where name = 'notification_email_function_url';
  select decrypted_secret into fn_secret from vault.decrypted_secrets where name = 'notification_webhook_secret';
  if fn_url is null or fn_secret is null then
    return new;
  end if;

  perform net.http_post(
    url := fn_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', fn_secret),
    body := jsonb_build_object('type', 'INSERT', 'table', 'notifications', 'schema', 'public', 'record', to_jsonb(new))
  );
  return new;
exception when others then
  -- Email is best effort; never block the notification insert.
  raise warning 'notify_email_on_notification_insert failed: %', sqlerrm;
  return new;
end;
$$;

revoke all on function public.notify_email_on_notification_insert() from public, anon, authenticated;

drop trigger if exists notifications_send_email on public.notifications;
create trigger notifications_send_email
  after insert on public.notifications
  for each row execute function public.notify_email_on_notification_insert();
