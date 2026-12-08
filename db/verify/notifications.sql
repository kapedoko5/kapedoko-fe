-- =========================================================
-- KapéDoko — In-app notifications checks (manual)
-- =========================================================
-- For 20261208_notifications.sql. Run on a staging / branch
-- database first. Statements are commented out on purpose:
-- run them one by one in the SQL editor as the table owner,
-- then repeat the client ones with a user JWT (or the API).
-- Expected outcomes are in comments.
-- =========================================================

-- --- Shape ---
-- select column_name, data_type, is_nullable, column_default
-- from information_schema.columns
-- where table_schema = 'public' and table_name = 'notifications'
-- order by ordinal_position;
-- Expected: id, recipient_id, type, category, title, body, link, meta, dedupe_key, read_at, created_at.

-- select indexname, indexdef from pg_indexes where tablename = 'notifications';
-- Expected: recipient_created, recipient_unread (partial), recipient_dedupe_uidx (unique, partial), created.

-- select * from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'notifications';
-- Expected: one row.

-- select tgname, tgrelid::regclass from pg_trigger where tgname like 'notifications_%';
-- Expected: shops (insert + update), shop_claims, shop_amenity_verifications, content_reports, reviews.

-- select jobname, schedule, command from cron.job where jobname = 'purge-old-notifications';
-- Expected: 47 19 * * * / select public.purge_old_notifications()

-- --- Privileges ---
-- select grantee, privilege_type from information_schema.role_table_grants
-- where table_name = 'notifications';
-- Expected: authenticated SELECT only (plus owner / service_role). No anon.

-- select p.proname, has_function_privilege('authenticated', p.oid, 'execute') as auth_exec,
--        has_function_privilege('anon', p.oid, 'execute') as anon_exec
-- from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public'
--   and p.proname in (
--     'notify', 'notify_staff', 'purge_old_notifications',
--     'list_my_notifications', 'unread_notification_count', 'mark_notifications_read',
--     'get_notification_preferences', 'set_notification_preference'
--   );
-- Expected: notify / notify_staff / purge_* false for both.
--           The five client RPCs: auth_exec true, anon_exec false.

-- --- Client RPCs (as a signed-in user) ---
-- select * from public.list_my_notifications();               -- newest first, <= 30
-- select * from public.list_my_notifications(null, 500);      -- capped at 100
-- select * from public.list_my_notifications('<created_at of last row>', 30); -- next page
-- select public.unread_notification_count();
-- select public.mark_notifications_read(array['<notification-id>']::uuid[]);
-- select public.mark_notifications_read();                    -- all read
-- select * from public.get_notification_preferences();        -- 5 rows, muted false by default
-- select public.set_notification_preference('staff', true);
-- select public.set_notification_preference('nope', true);    -- Expected: Unknown notification category

-- Direct writes from a client must fail:
-- insert into public.notifications (recipient_id, type, category, title, body)
-- values (auth.uid(), 'x', 'staff', 'x', 'x');                -- Expected: permission denied
-- update public.notifications set read_at = now();            -- Expected: permission denied
-- select public.notify(auth.uid(), 'x', 'staff', 'x', 'x');   -- Expected: permission denied

-- Another user's rows are invisible:
-- select count(*) from public.notifications where recipient_id <> auth.uid();  -- Expected: 0

-- --- Helper (as owner, in a transaction you roll back) ---
-- begin;
-- select public.notify('<user-id>', 'test.ping', 'moderation', 'Hello', 'World', '/app', '{}', 'test:1');
-- select public.notify('<user-id>', 'test.ping', 'moderation', 'Hello', 'World', '/app', '{}', 'test:1');
-- -- Expected: first returns an id, second returns null (dedupe).
-- insert into public.notification_preferences (user_id, category, muted) values ('<user-id>', 'moderation', true);
-- select public.notify('<user-id>', 'test.ping', 'moderation', 'Hello', 'World', null, '{}', 'test:2');
-- -- Expected: null (muted).
-- select public.notify(null, 'test.ping', 'moderation', 'Hello', 'World');   -- Expected: null
-- rollback;

-- --- Trigger flows (run the real admin actions from the portal) ---
-- 1. User submits a cafe            → each admin: staff.new_submission (/admin/requests)
-- 2. Admin approves it              → submitter: cafe.approved "<name> is live!" (/app/cafes/<id>)
--    Admin rejects one with reason  → submitter: cafe.rejected "Reason: <reason>" (/app/profile)
--    Admin CSV import / create      → no notifications
-- 3. User claims a cafe             → each admin: staff.new_claim (/admin/claims)
--    Admin verifies                 → claimant: claim.verified (/owner)
--    Admin rejects                  → claimant: claim.rejected with reason
-- 4. Admin transfers ownership      → old owner: ownership.transferred_away
--                                     new owner: ownership.transferred_to
-- 5. Owner proposes a new name      → each admin: staff.name_change_pending (/admin/cafes)
--    Admin accepts / rejects        → verified owners: owner.name_change_accepted / _rejected
--    Owner reverts own proposal     → no notification
-- 6. Owner sends amenity proof      → admins AND auditors: staff.new_amenity_proof (/admin/verifications/<id>)
--    Staff approves / rejects       → owner: owner.amenity_proof_approved / _rejected
-- 7. User reports a review          → each admin: staff.new_report (/admin/moderation)
--    Admin hides it                 → reporter: report.resolved (took action)
--                                     review author: review.hidden
--    Admin dismisses one            → reporter: report.resolved (left it up)
--
-- After each step:
-- select recipient_id, type, category, title, body, link, dedupe_key, created_at
-- from public.notifications order by created_at desc limit 20;

-- A notification failure must not block moderation. In a
-- transaction you roll back, break notify() on purpose and
-- confirm moderate_shop_claim still succeeds with a WARNING:
-- begin;
-- alter table public.notifications add constraint _tmp_block check (false) not valid;
-- select public.moderate_shop_claim('<pending-claim-id>', 'verified');
-- -- Expected: returns the claim; log shows "notifications_on_claim_change skipped".
-- rollback;

-- --- Backfill ---
-- select type, count(*), min(created_at), max(created_at)
-- from public.notifications
-- where meta ->> 'backfilled' = 'true'
-- group by type order by type;
-- Expected: only user-facing types (no staff.*), created_at >= 2026-12-01 (Manila).

-- Re-running 20261208_notifications.sql must not change these counts.
-- select dedupe_key, recipient_id, count(*) from public.notifications
-- where dedupe_key is not null group by 1, 2 having count(*) > 1;
-- Expected: 0 rows.

-- --- Retention ---
-- select public.purge_old_notifications();      -- returns rows deleted (older than 90 days)
-- select public.purge_old_notifications(3);     -- Expected: Keep notifications for at least 7 days
