-- =========================================================
-- KapéDoko — Plan, subscription, Pioneer and settings tables (manual checks)
-- =========================================================
-- For 20261215_plan_subscriptions_pioneer.sql. Table shape, RLS
-- and seeds only; entitlement and gate checks belong in
-- plans_entitlements.sql (ticket #88). Run on a staging / branch
-- database first. Statements are commented out on purpose: run
-- them one by one in the SQL editor, with an anon key and with
-- user JWTs for: an owner (O), a different owner (X) and an
-- admin. Expected outcomes are in comments.
-- =========================================================

-- --- RLS enabled and forced on every new table ---
-- select relname, relrowsecurity, relforcerowsecurity
-- from pg_class
-- where relnamespace = 'public'::regnamespace
--   and relname in ('plan_tiers', 'program_settings', 'owner_subscriptions',
--                   'owner_subscription_shops', 'plan_requests',
--                   'pioneer_enrollments', 'plan_downgrade_card_choices')
-- order by 1;
-- Expected: 7 rows, both columns true.

-- --- No write privileges for API roles ---
-- select table_name, grantee, privilege_type
-- from information_schema.role_table_grants
-- where table_schema = 'public'
--   and grantee in ('anon', 'authenticated')
--   and table_name in ('plan_tiers', 'program_settings', 'owner_subscriptions',
--                      'owner_subscription_shops', 'plan_requests',
--                      'pioneer_enrollments', 'plan_downgrade_card_choices')
-- order by 1, 2, 3;
-- Expected: only SELECT, only for authenticated (owner_subscriptions,
-- plan_requests and pioneer_enrollments are column grants, so they show
-- in information_schema.column_privileges instead).

-- --- Seeds ---
-- select code, label, monthly_price, limits, sort_order from public.plan_tiers order by sort_order;
-- Expected: starter {stamp_cards 1, cashier_seats 0, gallery_photos 3},
--           pro {5, 3, 8}, chain {null, null, 8}; monthly_redemptions null;
--           prices null until an admin sets them.
-- select key, value from public.program_settings order by key;
-- Expected: chain {min_cafes 3}; limits {redemptions_mode soft, near_pct 80,
--           grace_days 7}; pioneer {enabled, tier pro, slots_total 50,
--           free_days 365, exclude_big_chains, one_per_owner};
--           stamp_cards {general_availability true}.

-- --- As anon ---
-- select * from public.plan_tiers;           -- Expected: permission denied
-- select * from public.owner_subscriptions;  -- Expected: permission denied
-- select * from public.pioneer_enrollments;  -- Expected: permission denied

-- --- As owner O ---
-- select id, tier, source from public.owner_subscriptions;   -- Expected: O's rows only
-- select * from public.owner_subscription_shops;             -- Expected: cafes on O's subscriptions only
-- select id, status from public.plan_requests;               -- Expected: O's rows only
-- select shop_id, status from public.pioneer_enrollments;    -- Expected: O's rows only
-- select count(*) from public.plan_tiers;                    -- Expected: 0 (catalog comes from get_plan_catalog, T1.2)
-- select count(*) from public.program_settings;              -- Expected: 0
-- select admin_notes from public.owner_subscriptions;        -- Expected: permission denied
-- insert into public.plan_requests (owner_id, requested_tier)
--   values (auth.uid(), 'pro');                              -- Expected: permission denied
-- update public.pioneer_enrollments set free_until = now() + interval '9 years';  -- Expected: permission denied

-- --- As owner X ---
-- Same reads as O. Expected: none of O's rows.

-- --- As admin ---
-- select count(*) from public.owner_subscriptions;  -- Expected: every row
-- select count(*) from public.plan_tiers;           -- Expected: 3
-- update public.program_settings set value = value where key = 'chain';  -- Expected: permission denied (writes via RPCs)
