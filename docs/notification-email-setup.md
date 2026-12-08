# Notification email setup

Only `cafe.approved`, `cafe.rejected`, `claim.verified`, and `claim.rejected` are emailed. All other types stay in-app. Rows older than 24h and muted categories are skipped, so the Dec 1 backfill sends nothing.

## 1. Verify the sending domain in Resend
In Resend, add your domain (e.g. `kapedoko.com`), add the DKIM/SPF (and optional DMARC) DNS records it shows, and wait until it says Verified. Create an API key with "Sending access".

## 2. Set secrets
```
supabase secrets set \
  RESEND_API_KEY=<resend key> \
  NOTIFICATION_WEBHOOK_SECRET=$(openssl rand -hex 32) \
  SITE_URL=https://kapedoko.com \
  EMAIL_FROM="Kapedoko <hello@kapedoko.com>"
```
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided to Edge Functions automatically. Note the generated webhook secret; you need it in step 4.

## 3. Deploy
```
supabase functions deploy send-notification-email --no-verify-jwt
```
`--no-verify-jwt` is required because the caller is a database trigger; access is guarded by the `x-webhook-secret` header.

## 4. Connect the database (pick one)
Apply `db/20261208_notifications.sql` first.

- Dashboard: Database > Webhooks > Create. Table `public.notifications`, event Insert, type Supabase Edge Functions (or HTTP Request to the function URL), method POST, add header `x-webhook-secret: <secret>`.
- SQL: store the two Vault secrets described at the top of `db/20261208_notification_email_webhook.sql`, then run that file. Do not do both, or users get duplicate sends (Resend idempotency keys would mostly absorb it, but avoid it).

## 5. Test with one row
Insert one row for your own user (service role / SQL editor):
```sql
insert into public.notifications (recipient_id, type, category, title, body, link, meta, dedupe_key)
values ('<your user id>', 'cafe.approved', 'submissions', 'Your cafe is live',
        'Beans & Co was approved.', '/app', '{"cafe_name":"Beans & Co"}', 'manual-test-1');
```
Check Edge Function logs (`supabase functions logs send-notification-email`) and your inbox. Re-inserting with the same `dedupe_key` is deduped by Resend for 24h. To test the guard: a request without the header returns 401.
