-- =========================================================
-- KapéDoko — Public plan catalog: Pioneer slots used
-- =========================================================
-- Adds settings.pioneer.slots_used to public.get_plan_catalog(), so the
-- public landing page can show "{used} of 50 Pioneer Pro spots claimed".
-- Functions only: no table, column, policy or row is changed.
--
-- Run AFTER 20261219_plan_admin_rpcs.sql. Needs:
--   get_plan_catalog(), plan_setting_int()  20261216_plan_entitlements.sql
--   pioneer_slot_counts()                   20261219_plan_admin_rpcs.sql
-- Safe to re-run (create or replace).
--
-- What is exposed
--   * One integer: how many Pioneer slots are held (status active or
--     graduated, the same count admins see). No owner, café or
--     enrollment rows.
--   * pioneer_slot_counts() stays revoked from public, anon and
--     authenticated. get_plan_catalog() is security definer, so it runs
--     as its owner and can read the count; callers cannot call the
--     helper directly.
--
-- The body below is the 20261216 definition unchanged, except for the
-- one added 'slots_used' line in the pioneer object. Security
-- settings and grants are the same as before.
--
-- Rollback: re-run the get_plan_catalog() block from
-- 20261216_plan_entitlements.sql (it has no 'slots_used').

create or replace function public.get_plan_catalog()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'tiers', coalesce((
      select jsonb_agg(jsonb_build_object(
          'code', t.code,
          'label', t.label,
          'monthly_price', t.monthly_price,
          'currency', t.currency,
          'features', t.features,
          'limits', t.limits,
          'sort_order', t.sort_order
        ) order by t.sort_order, t.code)
      from public.plan_tiers t
    ), '[]'::jsonb),
    'settings', jsonb_build_object(
      'grace_days', public.plan_setting_int('limits', 'grace_days', 7),
      'near_pct', public.plan_setting_int('limits', 'near_pct', 80),
      'redemptions_mode', coalesce((
        select ps.value ->> 'redemptions_mode'
        from public.program_settings ps
        where ps.key = 'limits'
      ), 'soft'),
      'chain_min_cafes', public.plan_setting_int('chain', 'min_cafes', 3),
      'pioneer', jsonb_build_object(
        'enabled', coalesce((
          select (ps.value -> 'enabled') = 'true'::jsonb
          from public.program_settings ps
          where ps.key = 'pioneer'
        ), false),
        'tier', (
          select ps.value ->> 'tier'
          from public.program_settings ps
          where ps.key = 'pioneer'
        ),
        'free_days', public.plan_setting_int('pioneer', 'free_days', 365),
        'slots_total', public.plan_setting_int('pioneer', 'slots_total', 50),
        'slots_used', (select c.slots_used from public.pioneer_slot_counts() c)
      )
    )
  );
$$;

comment on function public.get_plan_catalog() is
  'Public tier catalog: code, label, monthly_price (null = coming soon), currency, features, limits, plus grace / warning / Chain / Pioneer settings (including Pioneer slots_used). No owner data.';

-- Same grants as 20261216_plan_entitlements.sql.
revoke all on function public.get_plan_catalog() from public;
grant execute on function public.get_plan_catalog() to anon, authenticated;
