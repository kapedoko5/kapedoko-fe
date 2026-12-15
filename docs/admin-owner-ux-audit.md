# Admin + Owner dashboard UX audit

Scope: `app/pages/admin/**`, `app/pages/owner/**`, `AdminShell`, `OwnerShell`, shared admin/owner components.
Rules: copy, layout and navigation only. No route, DB, API, permission or plan-gate changes.
Status: **done** = shipped in this pass, **deferred** = noted, not changed (reason given).

## Shells and navigation

| Issue | Fix | Status |
|---|---|---|
| Admin menu was a flat list of 20 items in build order (Analytics 2nd, Moderation last, Users near the end). | Grouped by task: (top) Overview, Analytics · Review · Catalog · Owners · Promote · Settings. Queues first. `ADMIN_NAV_GROUPS` in `utils/admin-nav.ts`. | done |
| Owner menu was flat; Claims last, Plan between Staff and Claims. | Grouped: (top) Overview, Analytics · Your cafes · Loyalty · Account. `OWNER_NAV_GROUPS` in `utils/owner-nav.ts`. | done |
| Queue badges (Requests, Claims, Proofs) only showed on pages that passed counts. Reports had no badge. | Shell reads already-cached admin state (`kd-admin-*`, `kd-amenity-verifications`) so badges persist on every page; added Reports badge. No new fetches. Owner Claims badge does the same with `kd-shop-claims`. | done |
| Nav labels mismatched page titles ("Proofs" vs "Amenity proofs", "Plans" vs "Plans & settings", "Owners" vs "Owners & subscriptions", "Requests" vs "Cafe requests", "Claims" vs "Ownership claims"). | Page titles now match the nav label. | done |
| "Dashboard" / "Desk" nav labels vague; "Desk" is also the portal name. | Both renamed to **Overview** (routes and ids unchanged). | done |
| "Moderation" is jargon for a list of user reports. | Nav + title: **Reports**. | done |
| "Counter staff" too long for nav. | Owner nav: **Staff** (page keeps "Counter staff"). | done |
| Auditor menu showed admin brand label; order put Proofs first. | Brand line says "Auditor"; auditor menu is one Review group: Audits, Proofs (same gating as `middleware/auditor.ts`). | done |
| Badges had no accessible meaning. | `aria-label="N waiting"`. | done |
| Back buttons. | Already explicit-parent everywhere via `adminBackNav` / `ownerBackNav`; no gaps found. | done (no change) |

## Admin

| Page | Issue | Fix | Status |
|---|---|---|---|
| Overview | Queue rails had no route to the full queue; "Waiting to verify" / "Amenity proofs" headings differ from nav. | Rails titled Requests / Claims / Proofs with a "See all" link; reports block gets "See all"; slip button "Open moderation" → "Review". | done |
| Overview | Lede was a tagline. | "What needs you first, then the totals." | done |
| Requests | Bulk dock said "send the whole crate". Lede used "stamp a listing". | Plain wording ("Review one at a time, or decide all N…"); lede "Approve new cafes to put them on Home and Map." | done |
| Requests / Proofs | Single Approve asks for confirmation (not destructive). | Kept: approval publishes publicly and is a queue action; changing it is a behaviour call. | deferred |
| Claims | Two-sentence lede. | "Check that each person really runs the cafe." | done |
| Proofs | "Write a rejection" button inconsistent with Requests/Claims ("Reject"). | "Reject". | done |
| Audits | Lede jargon ("Needs-recheck first, then stale visits…"); "New audit" vs "Add …" elsewhere. | "Cafes due a visit come first."; button/title **Log audit**. | done |
| Cafe audits | "Append-only history…" | "Visits can’t be edited. Log a new one to correct it." | done |
| Reports | Empty state gave no closure. | "No open reports. You’re all caught up." | done |
| Cafes | "Tick cafes / Done ticking", "Publish N ticked", "Stamp this logo?" | "Select / Done", "Publish N selected", "Change these logos?" / "Use logo"; logo dialog copy plain. | done |
| Cafes | Lede mentioned Metro Manila limit nobody asked about. | "Find, edit, and publish any cafe." | done |
| Import cafes | Crate/stamp metaphor everywhere ("stamp the crate", "To stamp", "Stamp the ready ones"). | "Keep or skip", "To decide", "Keep all ready", "No cafes in this filter." | done |
| Import cafes | CSS class names use `crate-*`. | Left; not user-facing. | deferred |
| Events / Badges / Vibe tags / Price marks / Ads / Pins / Pioneers / Plans / Owners / Users / Stamp cards / Theme | Ledes 2–3 sentences, some jargon ("Look lives on the name", "ink up to five"). | One short sentence each. | done |
| Stamp cards | "New stamp card" vs "Add …" pattern; "Counter staff" secondary link. | "Add stamp card"; "Staff". | done |
| Theme (admin + owner) | "Stamp this look", "now wears this ink". | "Save theme", "now uses this theme". Theme ledes rewritten. | done |
| Owners / Plans | Cross-links named "Plans & settings". | "Plans". | done |
| Analytics board (`DeskAnalyticsBoard`) | Dense, but shared with owner analytics and test-covered. | Not touched. | deferred |
| Large forms (cafe form, loyalty card form, event form) | Long, but already grouped with fieldsets; changes risk tested copy. | Not touched this pass. | deferred |
| Remaining non-destructive confirms (Reactivate user, Enroll Pioneer) | Confirm on a reversible action. | Kept: Pioneer slots are limited; reactivation affects access. | deferred |

## Owner

| Page | Issue | Fix | Status |
|---|---|---|---|
| Overview | Title "Desk"; lede wordy. | "Overview"; "Your cafes, and what still waits on us." | done |
| Overview / Cafes / Claims | Empty states used shelf/rail/land metaphors. | Plain: "No cafes yet. Once we approve your claim, the cafe shows here." etc. | done |
| Cafes | Empty state was a dead end. | "See claims" link. | done |
| Cafe edit | Lede told owners to verify "from Desk" with no link (dead end). | Header action **Verify amenities** → `/owner/cafes/:id/verify`; lede shortened. | done |
| Cafe edit (no access) | "An admin has to verify the claim first." | "You can edit this cafe once we approve your claim." | done |
| Stamp cards | "New stamp card" / "Make a stamp card". | "Add stamp card" everywhere. | done |
| Ad Poster | "A verified cafe has to land on this shelf…" | "You need a verified cafe before you can hang a poster." | done |
| Ad Poster | Nav label kept "Ad Poster" (plan feature name, asserted in tests). | — | deferred |
| Plan / Staff / Verify / Analytics | Mostly clear. | Ledes shortened where literal. | done |
