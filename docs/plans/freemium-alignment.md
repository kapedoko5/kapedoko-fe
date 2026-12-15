# KapeDoko: freemium and Pioneer alignment plan

Status: draft, planning only. Nothing here is built yet.
Planned with Opus 5.5 (High). File and line references come from the planning agent's codebase read and have not been re-verified; check them before building.

## 1. Goal

Align the app's features and state with the freemium model **before cafe owners start claiming listings**. Beta launch: the first 50 cafes get Pro features. No payments are collected yet (business registration is not done), so billing is deferred.

## 2. Decisions (as of 2026-12-15)

| Area | Decision |
|---|---|
| Payments | None in beta. Admin sets Pro and Chain base prices in a settings page; shown as "coming soon" to owners. |
| Pioneer cap | **50 cafes across the whole listing** (not per city). Stored as a setting (`slots_total`). |
| Pioneer benefit | Pro features free for **12 months** (editable in admin; set manually per enrollment). |
| Pioneer eligibility | National chains (`shops.is_chain`) excluded. One slot per owner account. |
| Redemption limit | Soft cap: never refuse an earned voucher; warn the owner and nudge to upgrade. |
| Downgrade | Grace period of at least 7 days (editable). During grace the owner **chooses which cards stay usable** (up to the new limit). If they choose nothing by the end of grace, the system keeps the most recently created cards up to the limit and deactivates the rest (card data and customer stamps are kept, not deleted, so an upgrade can restore them). Staff are demoted to regular users and extra photos are demoted. |
| Chain plan | An account with 3 or more cafes counts as Chain. Threshold editable in admin. |
| Starter | 1 active stamp card, **no cashier staff**, basic analytics. |
| Pro | 5 active stamp cards, 3 cashier seats, full analytics, custom card branding, priority search, theme, ad poster, 8 photos, QR poster generator. |
| Chain | Unlimited stamp cards, shared card across branches, cross-branch analytics, unlimited cashier seats. |
| Stamp cards at launch | Open to all Starter owners (within Starter limits). |
| Pro plan pin | Plan grants the Partner pin and Pro features automatically. **Derived from the plan, not stored as a placement row**, so a downgrade removes them with no cleanup. |
| Admin placements | Partner and Sponsored placements stay as separate admin add-ons. Map shows the higher of plan pin and placement pin; placement feature flags add to plan features. |
| Pin naming | Owner-facing copy calls the plan-derived pin the **"Pro pin"**; **"Partner"** is reserved for admin-granted placements. Internally they stay separate (plan pin from `shop_plan`, Partner from `shop_placements`). Consider a visibly different pin style so the two can be told apart on the map. |
| UI model | Opus 5.5 Medium for owner and admin dashboard UI work. |

## 3. Plan to feature matrix

| | Starter | Pro (incl. Pioneer) | Chain |
|---|---|---|---|
| Stamp cards | 1 active | 5 active | Unlimited, shareable across branches |
| Cashier staff | None | 3 seats | Unlimited |
| Analytics | Basic (30-day totals) | Full | Full + per-branch |
| Map pin | Standard | Pro pin (from plan) | Pro pin (from plan) |
| Search priority | No | Yes | Yes |
| Theme, poster, 8 photos | No | Yes | Yes |
| Branding on cards | No | Yes | Yes |
| QR poster generator | No | Yes | Yes |

## 4. Current state (per planning agent, verify before building)

- Paid access exists only as per-cafe placements (`partner`/`sponsored`) with a `features` jsonb; checked by `shop_has_feature(shop_id, feature)` (`db/20261125_placement_features.sql`, redefined in `db/20261126_placement_theme.sql`). Admin UI: `app/pages/admin/partnerships/index.vue`. No plan, tier, subscription, usage or pioneer concept.
- Stamp card, counter and cashier work was uncommitted on branch `feat/stamp-cards` and has no tier gating.
- Analytics is gated only in the client; the RPCs and RLS policy skip the feature check (`analytics_shop_scope`, `shop_traffic_benchmark`, `shop_traffic_events_staff_owner_read`).
- The 11-argument `update_owner_shop` caps the gallery at 8 without checking the feature; a stale 10-argument overload enforces 3. Verify with `\df update_owner_shop`.
- All enforcement must live in Postgres: `server/api/` is empty and the mobile build is a static `nuxt generate`.
- Search ranking is client-side (distance, then name) with no paid boost.
- `admin_audit_log` is written but has no viewer. No Terms page exists, only `/privacy`.
- `shops.is_chain` means a national chain for the map pin. It is not the Chain plan.

## 5. Design

### 5.1 Data model (new migrations in `db/`)

- `plan_tiers` (starter, pro, chain): label, monthly price (nullable), features jsonb, limits jsonb (null = unlimited). Config, not code.
- `program_settings` (key/value): pioneer (`enabled`, `tier`, `slots_total` 50, `free_days` ~365, discount settings, exclude big chains), limits (`redemptions_mode` soft, `near_pct` 80, `grace_days` 7), chain (`min_cafes` 3), stamp cards (`general_availability` true).
- `owner_subscriptions` + `owner_subscription_shops`: per account, tier, source (pioneer/paid/comp/trial), status, `starts_at`, `ends_at`, `grace_until`, optional locked price and discount, `billing_ref`, notes.
- `plan_requests`: owner "upgrade" requests (manual sales funnel).
- `pioneer_enrollments`: one row per cafe (unique), account, status (active/graduated/forfeited/revoked), `free_until`, optional discount, subscription link, badge link. No per-city table.
- Downgrade card choice: a column or table recording which cards the owner chose to keep (for example `loyalty_cards.keep_on_downgrade` or a small `downgrade_card_choices` table), plus a deactivation state that keeps card data and stamps.
- Plan covers a cafe only while the subscription's account is that cafe's verified owner (same rule as `shop_staff`), so ownership transfer or removal ends the plan automatically.
- Usage is calculated on read from existing ledgers (`loyalty_vouchers`, `loyalty_cards`, `shop_staff`, `shop_staff_invites`), month in Asia/Manila. Add an index on `loyalty_vouchers (redeemed_shop_id, redeemed_at) where status = 'redeemed'`.
- Expiry needs no cron for access: effective tier derives from dates. A job (cron, or on-read) applies the default card retention once grace ends and sends reminders.
- RLS: enable and force on all new tables; owners read only their own rows; all writes via `security definer` RPCs with `search_path = public`, audited with `admin_write_audit`; revoke from `anon`.

### 5.2 Entitlement layer

- SQL: `shop_plan`, `shop_limit`, `shop_usage`, `my_owner_plan`, `get_plan_catalog`, a public boolean-only `shop_search_priority` view.
- Redefine `shop_has_feature` as (placement feature) OR (plan feature). Existing call sites (theme, poster, `update_owner_shop`) keep working.
- The Partner pin comes from `shop_plan` at read time, merged with placement pins (higher tier wins).
- Client: new `app/utils/plans.ts` (pure, tested); extend `placement-features.ts` and `useShopOwnership.ts` (merge `my_owner_plan`, add `planFor`, `limitFor`, `usageFor`, `requestUpgrade`). Keep `hasFeature` as the API.

### 5.3 Server gates (Postgres)

| Gate | Rule |
|---|---|
| Analytics | Non-admins limited to `analytics_basic`; ranges over 30 days, hourly, benchmark, raw events and ad stats need `analytics_full`. Tighten the RLS policy. |
| Gallery | Cap at plan limit in the 11-argument `update_owner_shop`; drop or align the 10-argument overload. |
| Stamp cards | Count limit (Starter 1, Pro 5, Chain unlimited), branding only with `card_branding`, multi-cafe cards only with `multi_branch_card`, in `save_owner_loyalty_card`. |
| Cashier seats | Limit in `create_staff_invite` and `accept_staff_invite` (Starter 0, Pro 3, Chain unlimited). Keep the 50 hard cap. |
| Redemptions | Soft: calculate usage in `redeem_loyalty_voucher`, notify the owner at 80% and 100%. Never refuse an earned voucher. |
| Pioneer slots | `admin_enroll_pioneer` takes a single global advisory lock and checks the 50 cap, verified owner, not already enrolled, not `is_chain`, one per owner. |
| Downgrade | During grace the owner picks which cards to keep. After grace, unchosen extra cards become inactive (data and stamps kept), defaulting to keeping the most recently created cards up to the limit; staff demoted; extra photos hidden. Grandfather existing data; gates apply to new writes and to expiry. Needs an owner "choose cards to keep" RPC and a job that applies the default once grace ends. |

### 5.4 Admin dashboard

1. **Plans & settings** (`/admin/plans`): edit tier prices, features, limits, Pioneer settings, grace days, Chain threshold. Audited.
2. **Owners & subscriptions** (`/admin/owners`): per owner, tiers, source, dates, usage meters, open plan requests; assign or override tier, extend, cancel, record payment note.
3. **Pioneers** (section or page): "X of 50 used", list of enrolled cafes, enroll, extend, graduate, forfeit, revoke.
4. **Claims page**: show the claimant's other cafes, `is_chain`, remaining Pioneer slots; "Enroll as Pioneer Partner" with Verify (`admin_verify_claim` wraps `moderate_shop_claim` plus enrollment).
5. **Cafes list and edit**: Plan column and filter; Plan & Pioneer card; relabel "Big chain" to "Big chain (national)".
6. **Partnerships page** becomes "Pins & add-ons": price, billing reference, source of each feature.
7. **Audit log viewer** (`/admin/audit`) and **dashboard tallies** (follow-up).

### 5.5 Owner dashboard

1. Desk plan card: current plan, Pioneer status and end date, usage meters, upgrade call to action.
2. `/owner/plan`: compare tiers, subscriptions and dates, upgrade request (manual billing placeholder, prices from admin settings or "coming soon").
3. Locked-feature states replace the "partnership" copy and the silent filtering on analytics, ads and theme pages.
4. Stamp card form (branding locked on Starter, multi-cafe locked unless Chain, card count banner), staff page (seats used of limit), counter note when over redemption limit (owner-only).
5. Analytics: basic view for Starter, full board for Pro.
6. Pioneer badge (optional) via the existing badge awards.
7. Native shells: hide prices and payment links; show plan status only.
8. Downgrade card picker: during grace, a banner and screen where the owner selects which cards to keep; shows the default (most recent cards) that applies if they do nothing, and the grace end date.

### 5.6 Billing

- **Beta (now):** no payment code. Upgrade requests go to the admin queue; admin records any manual arrangement.
- **Later:** payment provider via a Supabase Edge Function webhook after business registration, receipts and tax requirements are sorted.

## 6. Launch blockers vs follow-ups

**Before inviting owners:** decide the open items below; commit and review the stamp-card work; plan, subscription, pioneer and settings tables; entitlement functions and the redefined `shop_has_feature`; all server gates and leak fixes; admin plan assignment, Pioneer enrollment and claims-page changes; owner plan card, plan page, locked states, meters and downgrade card picker; claim, notification and email copy rewrite; Terms and Pioneer agreement; SQL verify script, unit tests and a staging run.

**Can follow during the Pioneer window:** QR poster generator, priority search placement, full loyalty customer analytics, audit viewer, dashboard tallies, reminders, Chain cross-branch board, boost billing metadata, payment provider, teams for chains.

**Migration:** existing verified claims are implicit Starter; existing placements keep their features through the redefined `shop_has_feature`; early claimants are first in line for Pioneer slots; already-created cards and staff are grandfathered.

## 7. Task breakdown and model routing

Critical path: decisions, then commit stamp-card work, then tables, then entitlement functions, then (server gates, admin RPCs and client layer in parallel), then (owner UI, admin UI and copy in parallel), then verify, tests and a staging run.

| # | Task | Size | Model and effort |
|---|---|---|---|
| T0.1 | Commit and review stamp-card work; apply migrations to staging | M | Sonnet 5.5 Medium (build); Opus 5.5 High (review of auth-heavy RPCs) |
| T0.2 | Copy audit of "partnership", "free" and claim copy | S | Haiku 5.5 |
| T1.1 | Plan, subscription, pioneer and settings migration with RLS | M | Opus 5.5 High |
| T1.2 | Entitlement SQL and redefined `shop_has_feature`, voucher index | L | Opus 5.5 High |
| T1.3 | Server gates and leak fixes, including downgrade card choice RPC and default-retention job | L | Opus 5.5 High |
| T1.4 | Admin RPCs, all audited, global advisory lock for enrollment | M | Opus 5.5 High |
| T1.5 | Client layer: `plans.ts`, tests, `useShopOwnership` changes | M | Sonnet 5.5 Medium |
| T1.6 | Owner UI (including the downgrade card picker) | L | Opus 5.5 Medium |
| T1.7 | Admin UI | L | Opus 5.5 Medium |
| T1.8 | Claim, notification and email copy; Terms and Pioneer agreement pages | S-M | Opus 5.5 Medium; Haiku 5.5 for the copy search |
| T1.9 | SQL verify script and unit tests | M | Sonnet 5.5 Medium |
| T1.10 | Run tests, apply to staging, end-to-end run | S | Sonnet 5.5 Low |
| T1.11 | README, PRODUCT.md and ROADMAP updates | S | Haiku 5.5 |
| T2.x | QR poster, priority search, customer analytics, audit viewer, tallies, reminders | M-L | Sonnet 5.5 Medium; analytics RPC Opus 5.5 High |
| T3.x | Chain board, boost billing, payment provider, chain teams | M-L | Opus 5.5 High for auth and payments |

## 8. Testing

- Unit tests (`bun test`): `plans.test.ts` (feature merge, limit state, copy never says "forever", native price hiding), Pioneer date maths, default card retention ordering, plus updates to nav, route and traffic tests.
- SQL verify script (`db/verify/plans_entitlements.sql`), run as anon, Starter, Pro, Chain, staff and admin:
  - Starter cannot read 90-day or hourly analytics or the benchmark.
  - Starter `update_owner_shop` with more than 3 photos fails.
  - A second stamp card on Starter fails; a sixth card on Pro fails; Chain has no card limit.
  - A branded card on Starter fails.
  - A cashier invite on Starter fails.
  - A 51st Pioneer fails, including two sessions at once.
  - After an ownership transfer, the old account's Pro no longer applies.
  - An expired subscription moves to grace, then to Starter.
  - After grace, with no owner choice, the newest cards up to the limit stay active and the rest are inactive with data intact; with an owner choice, the chosen cards stay active.
  - An owner cannot read another account's subscriptions or requests.
  - `anon` has no execute on the new functions.
- Staging end-to-end: claim, verify with Pioneer, desk shows Pioneer Pro, create cards and an invite, set `ends_at` to the past, grace banner and card picker, Starter fallback, upgrade request. Repeat on a native build to confirm prices are hidden.
- Regression: theme and poster RPCs and existing partnership features still work through `shop_has_feature`.

## 9. Risks

- RLS and definer functions on new objects; regressions from redefining `shop_has_feature`; the two `update_owner_shop` overloads.
- Shipping gates after owners already used features means taking features away. This is why the gates are launch blockers.
- Hard limits at the counter erode customer trust, which is why the redemption cap is soft.
- Deactivated cards still hold customer stamps; the counter and customer wallet need clear states for inactive cards.
- Naming: "Big chain" (national) vs the Chain plan; "Partner" pin from plan vs Partner placement from admin.
- The Partner pin becomes common once up to 50 cafes are Pro; keep Sponsored as the top pin tier.
- App-store rules on prices and payment links in native builds.
- Legal: Terms of Service, Pioneer agreement, privacy page updates for loyalty and analytics data, and business registration and tax receipts before charging.
- Month boundaries in Asia/Manila; usage-on-read needs indexes on the Supabase free tier.

## 10. Open items

1. **Prices:** Pro and Chain base prices (admin-editable; not needed to launch the beta).
2. ~~Chain stamp card limit~~ Resolved: unlimited.
3. ~~Which cards stay usable on downgrade~~ Resolved: the owner chooses during grace; default is the most recently created cards up to the limit.
4. ~~Pin naming in owner-facing copy~~ Resolved: "Pro pin" for the plan pin, "Partner" only for admin-granted placements. Still to decide: whether the Pro pin gets its own map style.
5. **Priority search** labelling and distance band; excluded from the Popular filter per ROADMAP.
6. **Existing placements:** keep as add-ons (recommended) or convert to comp Pro.
7. **Terms of Service and Pioneer agreement:** drafts exist in the conversation and need review by a Philippine lawyer.
8. **Privacy page** update for aggregate loyalty analytics shown to owners.
9. ~~UI model~~ Resolved: Opus 5.5 Medium.
10. **Event Boosts:** whether owners can request events tied to their cafe, and how they are priced.
11. **Inactive cards:** whether customers can still view stamps on a deactivated card (recommended: view only, no new stamps).
