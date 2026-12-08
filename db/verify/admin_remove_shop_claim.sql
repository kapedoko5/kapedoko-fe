-- =========================================================
-- KapéDoko — Admin removes a verified ownership (manual checks)
-- =========================================================
-- For 20261209_admin_remove_shop_claim.sql. Run on a staging /
-- branch database first. Statements are commented out on
-- purpose: run them one by one in the SQL editor. RPC calls need
-- an admin JWT (auth.uid() is null in the SQL editor, so
-- is_admin() is false there). Expected outcomes are in comments.
-- =========================================================

-- --- Shape ---
-- select pg_get_constraintdef(oid) from pg_constraint
-- where conname = 'shop_claims_rejection_len';
-- Expected: ... between 1 and 500

-- select p.proname, p.prosecdef, p.proconfig,
--        has_function_privilege('authenticated', p.oid, 'execute') as auth_exec,
--        has_function_privilege('anon', p.oid, 'execute') as anon_exec
-- from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public' and p.proname in ('admin_remove_shop_claim', 'notifications_on_claim_change');
-- Expected: admin_remove_shop_claim prosecdef true, search_path=public, auth_exec true, anon_exec false.
--           notifications_on_claim_change auth_exec false, anon_exec false.

-- select prosrc like '%app.shop_claim_removal%' from pg_proc
-- where proname = 'notifications_on_claim_change';
-- Expected: true (the early return is live).

-- --- Pick a test claim ---
-- select c.id, c.shop_id, c.claimant_id, c.status, p.role::text as role,
--        (select count(*) from public.shop_claims o
--          where o.claimant_id = c.claimant_id and o.status = 'verified') as verified_total
-- from public.shop_claims c join public.profiles p on p.id = c.claimant_id
-- where c.status = 'verified'
-- order by c.reviewed_at desc limit 5;

-- --- Rejections (as admin) ---
-- select public.admin_remove_shop_claim('<claim-id>', '  ');          -- Expected: 3 to 500 characters
-- select public.admin_remove_shop_claim('<claim-id>', 'ok');          -- Expected: 3 to 500 characters
-- select public.admin_remove_shop_claim('<claim-id>', repeat('x', 501)); -- Expected: 3 to 500 characters
-- select public.admin_remove_shop_claim(gen_random_uuid(), 'Test');   -- Expected: Claim was not found
-- select public.admin_remove_shop_claim('<pending-or-rejected-claim-id>', 'Test');
-- Expected: Only a verified owner can be removed. This claim is pending/rejected.
-- As a non-admin JWT:
-- select public.admin_remove_shop_claim('<claim-id>', 'Test');        -- Expected: Admin only
-- As anon:                                                            -- Expected: permission denied

-- --- Happy path (as admin) ---
-- select public.admin_remove_shop_claim('<claim-id>', 'Owner asked to be removed');

-- select status, rejection_reason, reviewed_by, reviewed_at
-- from public.shop_claims where id = '<claim-id>';
-- Expected: rejected, 'Owner asked to be removed', the admin id, now.

-- select public.shop_has_verified_owner('<shop-id>');                 -- Expected: false
-- select * from public.shop_verified_owner('<shop-id>');              -- Expected: no rows

-- select role::text from public.profiles where id = '<claimant-id>';
-- Expected: 'user' if verified_total was 1; 'cafe-owner' if they manage another cafe;
--           unchanged if they are admin / auditor.

-- select type, category, title, body, link, meta, dedupe_key
-- from public.notifications
-- where recipient_id = '<claimant-id>'
--   and dedupe_key like 'claim.decision:<claim-id>:%'
-- order by created_at desc;
-- Expected: exactly ONE row for this removal:
--   ownership.removed | owner | '<Cafe> is no longer on your account'
--   | 'An admin removed your ownership. Reason: Owner asked to be removed'
--   | /app/profile | {claim_id, shop_id, shop_name, reason}
--   No 'ownership.transferred_away' row with the same epoch.
--   (No row at all if the claimant muted the 'owner' category.)

-- select action, entity_type, entity_id, metadata
-- from public.admin_audit_log
-- where action = 'claim.remove' and entity_id = '<claim-id>';
-- Expected: one row; metadata has shop_id, shop_name, claimant_id, reason, claimant_role.

-- Second call on the same claim:
-- select public.admin_remove_shop_claim('<claim-id>', 'Again');
-- Expected: Only a verified owner can be removed. This claim is rejected.

-- --- Transfer path still notifies as before ---
-- select public.admin_transfer_shop_ownership('<shop-id>', '<other-user-id>');
-- Expected: previous owner (if any) gets 'ownership.transferred_away'; new owner 'ownership.transferred_to'.

-- --- Flag does not leak ---
-- select current_setting('app.shop_claim_removal', true);
-- Expected: null or '' (never a claim id after the RPC returns).
