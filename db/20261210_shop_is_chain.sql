-- =========================================================
-- KapéDoko — Admins mark cafes as big chains (local by default)
-- =========================================================
-- Run AFTER 20260929_admin_portal.sql and
-- 20261013_shop_status_hidden.sql.
-- Safe to re-run. Additive: one new column with a default and
-- one new RPC. No table, column, or row is dropped, and
-- update_admin_shop is unchanged.
--
-- What it does:
--   * shops.is_chain (boolean, not null, default false). Every
--     existing and new cafe starts as local. Map shows local cafes
--     with a teal pin and big chains with the espresso cup pin.
--   * admin_set_shop_chain(ids, is_chain) flips the flag on 1 to
--     200 cafes and returns the updated rows. Only rows whose flag
--     actually changes are written, and each one gets an
--     admin_audit_log row: action 'shop.chain.set'.
--   * Writes go through the same admin bypass as other admin shop
--     writes (app.admin_shop_write), so coverage is not re-checked.
--     shops_before_write still bumps updated_at.
-- =========================================================

-- --- Column ---
alter table public.shops add column if not exists is_chain boolean not null default false;

comment on column public.shops.is_chain is
  'True when an admin marked this cafe as a big chain. False (default) means a local cafe, which gets the teal map pin.';

-- --- Admin RPC ---
create or replace function public.admin_set_shop_chain(
  p_shop_ids uuid[],
  p_is_chain boolean
)
returns setof public.shops
language plpgsql
security definer
set search_path = public
as $$
declare
  next_flag boolean := coalesce(p_is_chain, false);
  updated public.shops;
  changed_ids uuid[] := '{}';
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;
  if p_shop_ids is null or cardinality(p_shop_ids) < 1 then
    raise exception 'Choose at least one cafe.';
  end if;
  if cardinality(p_shop_ids) > 200 then
    raise exception 'Mark at most 200 cafes at a time.';
  end if;
  if not exists (select 1 from public.shops where id = any (p_shop_ids)) then
    raise exception 'Cafe was not found';
  end if;

  perform set_config('app.admin_shop_write', 'on', true);

  -- Changed rows only: an unchanged cafe keeps its updated_at and
  -- writes no audit row.
  for updated in
    update public.shops
    set is_chain = next_flag
    where id = any (p_shop_ids)
      and is_chain is distinct from next_flag
    returning *
  loop
    perform public.admin_write_audit(
      'shop.chain.set',
      'shop',
      updated.id::text,
      jsonb_build_object(
        'is_chain', updated.is_chain,
        'shop_name', updated.name
      )
    );
    changed_ids := changed_ids || updated.id;
    return next updated;
  end loop;

  -- Already-matching cafes come back as they are, so the caller
  -- always gets one row per existing id.
  return query
    select s.*
    from public.shops s
    where s.id = any (p_shop_ids)
      and s.id <> all (changed_ids);
end;
$$;

comment on function public.admin_set_shop_chain(uuid[], boolean) is
  'Admin only. Marks 1 to 200 cafes as big chains (true) or local (false). Returns the cafes; writes one shop.chain.set audit row per changed cafe.';

-- --- Privileges ---
revoke all on function public.admin_set_shop_chain(uuid[], boolean) from public, anon;
grant execute on function public.admin_set_shop_chain(uuid[], boolean) to authenticated;

notify pgrst, 'reload schema';
