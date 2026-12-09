-- =========================================================
-- KapéDoko — Big chain flag (manual checks)
-- =========================================================
-- For 20261210_shop_is_chain.sql. Run on a staging / branch
-- database first. Statements are commented out on purpose: run
-- them one by one in the SQL editor. RPC calls need an admin JWT
-- (auth.uid() is null in the SQL editor, so is_admin() is false
-- there). Expected outcomes are in comments.
-- =========================================================

-- --- Shape ---
-- select column_name, data_type, is_nullable, column_default
-- from information_schema.columns
-- where table_schema = 'public' and table_name = 'shops' and column_name = 'is_chain';
-- Expected: boolean, NO, false

-- select count(*) filter (where is_chain) as chains,
--        count(*) filter (where not is_chain) as local
-- from public.shops;
-- Expected right after the migration: chains = 0 (unless the reviewed seed ran).

-- select p.proname, p.prosecdef, p.proconfig,
--        has_function_privilege('authenticated', p.oid, 'execute') as auth_exec,
--        has_function_privilege('anon', p.oid, 'execute') as anon_exec
-- from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public' and p.proname = 'admin_set_shop_chain';
-- Expected: prosecdef true, search_path=public, auth_exec true, anon_exec false.

-- --- Rejections (as admin) ---
-- select * from public.admin_set_shop_chain(null, true);               -- Expected: Choose at least one cafe.
-- select * from public.admin_set_shop_chain('{}'::uuid[], true);       -- Expected: Choose at least one cafe.
-- select * from public.admin_set_shop_chain(
--   array(select gen_random_uuid() from generate_series(1, 201)), true);
-- Expected: Mark at most 200 cafes at a time.
-- select * from public.admin_set_shop_chain(array[gen_random_uuid()], true);
-- Expected: Cafe was not found
-- As a non-admin JWT:
-- select * from public.admin_set_shop_chain(array['<shop-id>']::uuid[], true); -- Expected: Admin only
-- As anon:                                                                     -- Expected: permission denied

-- --- Happy path (as admin) ---
-- select id, is_chain, updated_at
-- from public.admin_set_shop_chain(array['<shop-id>']::uuid[], true);
-- Expected: one row, is_chain true, updated_at = now().

-- select action, entity_type, entity_id, metadata
-- from public.admin_audit_log
-- where action = 'shop.chain.set' order by created_at desc limit 3;
-- Expected: one row for <shop-id>, metadata {"is_chain": true, "shop_name": "..."}.

-- Re-run the same call: same row back, updated_at unchanged, no new audit row.
-- select id, is_chain, updated_at
-- from public.admin_set_shop_chain(array['<shop-id>']::uuid[], true);

-- Mixed batch: one already-chain, one local. Both come back as chains;
-- only the local one gets an audit row.
-- select id, is_chain
-- from public.admin_set_shop_chain(array['<shop-id>', '<other-shop-id>']::uuid[], true);

-- Back to local.
-- select id, is_chain
-- from public.admin_set_shop_chain(array['<shop-id>', '<other-shop-id>']::uuid[], false);
-- Expected: both is_chain false, two new audit rows with "is_chain": false.

-- --- Public read ---
-- As anon: select id, is_chain from public.shops where status = 'approved' limit 5;
-- Expected: rows with is_chain (column is readable like the rest of shops).
