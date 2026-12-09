-- KapéDoko seed: mark well-known big chains (is_chain = true).
-- REVIEW BEFORE RUNNING. The name patterns below are a starting
-- list, not a source of truth: run the select first, check every
-- row really is a chain branch (not a local cafe with a similar
-- name), then run the update.
-- Requires db/20261210_shop_is_chain.sql. Safe to run again.
-- Run in the SQL editor as the table owner. Admins can also flip
-- one cafe at a time from /admin/cafes/<id> (Cafe type).

-- 1. Review the matches.
select id, name, address, status, is_chain
from public.shops
where name ilike any (array[
  'starbucks%',
  'zus coffee%',
  'the coffee bean%',
  'bo''s coffee%',
  'pickup coffee%'
])
order by name;

-- 2. Mark them.
update public.shops
set is_chain = true
where is_chain = false
  and name ilike any (array[
    'starbucks%',
    'zus coffee%',
    'the coffee bean%',
    'bo''s coffee%',
    'pickup coffee%'
  ]);
