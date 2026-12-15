---
name: KapeDoko
description: Specialty coffee bag labels on a cool off-white shelf — ink, teal brand, orange accent for actions.
colors:
  primary-teal: "#1F6F6B"
  accent-orange: "#D9793B"
  shelf-field: "#F2F2F2"
  matte-stock: "#FAF8F5"
  ink: "#1c1917"
  brick-closed: "#8c3a2f"
  white: "#ffffff"
typography:
  display:
    fontFamily: "'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "1.325rem"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  display-persuade:
    fontFamily: "'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "clamp(2rem, 7vw, 4.15rem)"
    fontWeight: 700
    lineHeight: 1.02
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "clamp(1.7rem, 4.5vw, 2.75rem)"
    fontWeight: 700
    lineHeight: 1.06
    letterSpacing: "-0.03em"
  title:
    fontFamily: "'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "0.95rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "normal"
  body:
    fontFamily: "'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "0.7875rem"
    fontWeight: 400
    lineHeight: 1.3
    letterSpacing: "normal"
  label:
    fontFamily: "'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.3
    letterSpacing: "normal"
rounded:
  label: "16px"
  logo: "8px"
  none: "0"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  "2xl": "32px"
  gutter: "20px"
  gutter-wide: "40px"
  stack: "12px"
  section: "48px"
  tabbar: "72px"
components:
  button-print:
    backgroundColor: "{colors.accent-orange}"
    textColor: "{colors.ink}"
    rounded: "{rounded.label}"
    padding: "0 16px"
    height: "44px"
  button-print-active:
    backgroundColor: "{colors.accent-orange}"
    textColor: "{colors.ink}"
    rounded: "{rounded.label}"
    padding: "0 16px"
    height: "44px"
  chip-filter:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.label}"
    padding: "0 12px"
    height: "44px"
  chip-filter-active:
    backgroundColor: "{colors.accent-orange}"
    textColor: "{colors.ink}"
    rounded: "{rounded.label}"
    padding: "0 12px"
    height: "44px"
  input-search:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "0 12px"
    height: "46px"
  bag-label:
    backgroundColor: "{colors.matte-stock}"
    textColor: "{colors.ink}"
    rounded: "{rounded.label}"
    padding: "16px 40px 12px 16px"
  bag-demo:
    backgroundColor: "{colors.matte-stock}"
    textColor: "{colors.ink}"
    rounded: "{rounded.label}"
    padding: "20px 20px 16px"
  nav-tab:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    height: "44px"
  nav-tab-active:
    backgroundColor: "transparent"
    textColor: "{colors.primary-teal}"
    rounded: "{rounded.none}"
    height: "44px"
  nav-landing:
    backgroundColor: "{colors.shelf-field}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    height: "64px"
  link-print:
    backgroundColor: "transparent"
    textColor: "{colors.primary-teal}"
    typography: "{typography.title}"
    rounded: "{rounded.none}"
    padding: "0"
---

# Design System: KapeDoko

## Overview

**Creative North Star: "Coffee Bag Label"**

KapeDoko reads like specialty coffee packaging laid on a cool off-white shelf: dark ink for reading, teal for brand chrome, and orange for actions and highlights. The product name stays **kapé DOKO** / **KapeDoko**. Home is a stack of bag labels — shop name with an optional logo slot, a small Closed line when closed, origin, then Hours / WiFi / Outlets as icon-plus-words — not photo cards, not a route plate, not a dashboard of chips and stars.

Density is quiet and vertical. Shelf, header, filters, and the bottom menu sit on flat cool field `#F2F2F2`. Each bag-label face (and partner cards) uses a flat warm white `#FAF8F5` inside the hairline border — no stipple or shipping-tooth texture. Depth comes from that bordered flat face and ink rules, not lift shadows or textured panels. Map, Saved, and Profile keep their own layouts but inherit this palette and type. Web `/` is the same shelf loosened into a playful **sticker sheet** (issue #70): the offer “Filter your next brew.” in the display clamp beside a flat CSS phone showing a mini Home, peeled stickers (WiFi ✓, Plugs ✓, a vibe, a doodled cup), then a WiFi/Plugs filter spotlight, a vibe sticker spotlight, three numbered how-it-works stamps, a proof board, and a big orange close stamp. Native shells skip `/` and open `/app`.

Rejected by this system: warm enamel as the full-page field, Satoshi or condensed all-caps UI faces, floating elevated cards, icon-only bottom navigation without words, and a "Review WiFi and outlets" control on the bag label. Do not use orange as small body text on stock (≈2.8:1) — put ink on orange fills instead. Web `/` refuses a photo hero and a SaaS icon-card grid; work-readiness is printed in words. Royalty-free photos may appear on `/` only as small decorative polaroid stickers (never as the hero, never presented as a listed shop).

**Key Characteristics:**
- Cool shelf field `#F2F2F2`; flat warm-white label faces `#FAF8F5`
- Teal brand chrome, orange action accent, ink reading
- Kumbh Sans only — variable Google Font, regular and bold, sentence case
- Bag labels: 16px corners, logo slot left of name, Closed in brick under the name, facts as icon plus words
- Menu is Lucide icon plus word; an orange mark slides to the active tab; active label is teal
- Web `/` offer “Filter your next brew.” at `clamp(2rem, 7vw, 4.15rem)`; sample bags and filter stamps prove the product; native shells skip this page
- Web `/` only: tilted stickers, hand-drawn inline-SVG doodles, numbered stamps, polaroid stickers — all flat print

## Colors

Reading stays ink on the field or stock. Teal owns brand chrome; orange owns fills, ratings, amenity icons, and selected highlights.

### Primary
- **Teal** (#1F6F6B): Brand primary — `--kd-primary` / HSL `--primary`. Focus rings, links, active tab labels, caret, partner badges, outline retries. Brand chrome, not button fills.

### Accent
- **Orange** (#D9793B): `--kd-accent` / HSL `--secondary`. Button fills, active filter chips, tab indicator mark, save heart and save-fill strip, amenity icons beside Hours / WiFi / Outlets, text selection. On orange fills use ink `#1c1917` (≈5.6:1) — cream on orange fails AA (~2.8:1). Never use orange as small text on stock.

### Neutral
- **Shelf Field** (#F2F2F2): Flat Home chrome, shelf, filters hinterland, the tab bar, and the web landing field. Cool 5% off-white; not warm enamel.
- **Matte Stock** (#FAF8F5): Flat bag-label face, partner card fill, landing demo bag, proof sheet, and close panel. Not the page field; not the old yellow enamel; no tooth/stipple texture.
- **Ink** (#1c1917): Primary reading color — cafe names, origin, fact keys and values, inactive tabs, inactive chip text, body copy, landing offer and ledes, and the default hairline border mix. Do not recolor cafe names or the page to teal.
- **White** (#ffffff): Skeleton shimmer; pure white is optional for label faces but warm white `#FAF8F5` is the default.
- **Brick Closed** (#8c3a2f): One "Closed" line under the cafe name on bag labels; also destructive / error elsewhere. Not a second brand accent for chrome.

### Named Rules
**The Stock Reading Rule.** Body copy and cafe names stay ink `#1c1917`. Teal and orange are roles, not a whole-page tint.

**The Accent Contrast Rule.** Orange is for fills, marks, and amenity icons. Put ink on orange fills. Do not put orange text on cream stock.

**The Shelf Field Rule.** Shelf, header, filters hinterland, and the bottom menu sit on flat `#F2F2F2`. Bag-label faces use flat warm white `#FAF8F5` — no `bag-stock.png` tile, no stipple. Do not paint texture across chrome.

## Typography

**Display Font:** Kumbh Sans (Google Fonts variable 100–900; system sans fallback)
**Body Font:** Kumbh Sans (same family)

**Character:** One quiet geometric sans for the whole UI. Weight and size carry hierarchy; case stays natural (title case / sentence case). The brand lockup is the raster wordmark; UI type does not imitate condensed packing stamps. Satoshi remains in unused `@font-face` leftovers and is not part of this system.

### Hierarchy
- **Display** (700, 1.325rem, line-height 1.05, tracking −0.03em): Cafe name on each bag label. Home operate type — do not replace with the landing clamp.
- **Display Persuade** (700, `clamp(2rem, 7vw, 4.15rem)`, line-height 1.02, tracking −0.035em): Web `/` offer only ("Find a cafe you can actually work from"). Cap the line at ~12–14ch.
- **Headline** (700, `clamp(1.7rem, 4.5vw, 2.75rem)`, line-height 1.06, tracking −0.03em): Landing section titles (close panel). Proof titles sit slightly smaller at `clamp(1.6rem, 4vw, 2.4rem)`, line-height 1.08.
- **Title** (700, ~0.95–1.05rem): Search field text, Add a cafe, Open the app, partner names, landing ledes, and other primary interactive copy.
- **Body** (400–700, 0.7875–0.85rem, line-height 1.3): Fact values (bold), fact keys, general reading, landing proof notes.
- **Label** (400–700, 0.6875–0.75rem): Filter chips, state line, Closed, origin, tab words, greeting name, landing caption and footer links.

### Named Rules
**The Kumbh Sans-Only Rule.** UI type is Kumbh Sans regular or bold. Do not introduce Satoshi, condensed caps faces, serif display for body UI, or a second UI family.

**The Words-With-Icons Rule.** Hours, WiFi, outlets, and distance keep readable words; Lucide icons (~15px, orange) sit beside the keys. Closed stays a small brick text line under the name. The bottom menu pairs each Lucide icon with its word — never icon-only destinations.

**The Persuade Display Rule.** The web `/` offer uses `clamp(2rem, 7vw, 4.15rem)`. Home cafe names stay 1.325rem. Do not carry the persuade clamp into `/app`.

## Layout

Phone-first vertical shelf. Horizontal gutter is 20px. Labels stack with 12px between bags. Header chrome is at least 72px tall including safe area; the bottom menu is 72px plus safe-area inset. Size classes, not device names: compact (`< 600px`, phone and folded cover) keeps one column and the bottom menu; medium (`600–839px`, unfolded fold) and expanded (`≥ 840px`, desktop) move that menu into an 80px left rail and pack bag labels two across (three from `1200px`). Reading surfaces (auth, profile, review, submit) stay a readable column (`~36rem`), not a stretched phone mock. Map on compact keeps bottom sheets; on medium+ the nearby list and cafe/event detail dock as a side pane. Home, Search, and Saved do the same: a cafe or event tap opens that pane on the right; compact still opens the page. On medium+ the pane is resizable from the left spine, from 280px up to half the viewport. Dual-screen spanning leaves the hinge empty.

Home chrome puts a time-of-day greeting (and optional first name) on the left and the kapé DOKO wordmark on the right. Search sits under that row as a full-width underline field. When any cafe has `markerTier === 'partner'`, a partner placement sits between search and filters; otherwise that slot is hidden. Filters are a single horizontal scroll of printed tags. Compact lists one column of bag labels; wider sizes keep the same labels in a grid. Infinite scroll appends more labels without changing density.

Web `/` is a marketing shelf on the same field, not a second identity. Compact stacks sticky wordmark + Open the app, then the offer, then the demo bag (filters above the label). Expanded (`≥ 840px`) puts the offer beside the demo bag and widens the gutter to 40px. The work-path bag stays one column. Medium (`≥ 600px`) reveals the How it works text link in the sticky bar. Native Capacitor shells never show this page; they replace-navigate to `/app`.

### Named Rules
**The Shelf Rule.** Home is greeting + wordmark → search → optional partner placement → filters → bag labels. Do not introduce photo grids or map-first chrome. Compact stays one column; medium and expanded may sit labels side by side as the same bag, never as a different card type.

**The Persuade Shelf Rule.** Web `/` is sticky wordmark (Vibes + How it works links from 600px) + Open the app, then the offer beside the phone stage (stacked below 840px), then Filter spotlight → Vibe spotlight → How it works → Proof → Close. Native shells skip this page. Do not add a photo hero or icon-card grid to the marketing shelf.

**The Sticker Sheet Rule (web `/` only).** Stickers, stamps, and polaroids may tilt (±1–8°), use 1.5–2px ink borders, a folded peel corner, and orange / teal / ink / stock fills. Doodles are inline SVG in ink with orange or teal accents, always `aria-hidden`. Photos are royalty-free (e.g. Pexels) and only inside polaroid stickers, `NuxtImg` webp, lazy, decorative. Sample cafes are fictional and print “Sample · <area>”. No invented counts or testimonials; show stats only from a live source. `/app` keeps the calmer label system.

## Elevation & Depth

Flat print. No ambient drop shadows on labels, chips, or the tab bar — on web `/` too: sticker depth comes from thicker ink borders, tilt, and peel corners, never blur shadows. Presence comes from the flat label face, 1px ink-mix borders, and occasional inset press marks on active controls. Focus is a 2px teal outline, not a glow.

Motion is short paper behavior: labels settle in (~460ms ease-out), fact blocks reprint with a vertical clip (~520ms), filter list swaps fade/slide 8px (~220ms), saving fills the right heart strip (~280ms), and the bottom menu’s orange active mark slides to the selected tab (~220ms) with a short stamp press on tap. On medium+ a cafe or event tap reprints a detail sheet from the right spine of the shelf (~480ms clip, then the white face prints ~520ms) and dismiss clips it back faster (~280ms). The landing demo bag uses the same settle and reprint clips; Open the app stamps in (scale 0.98, ink inset) on press. On web `/`, sections fade + rise 12px once on scroll (`useRevealOnScroll`), stickers spring-slap in (~520ms overshoot), doodled steam drifts, and hover tilts apply only on fine pointers. Reduced motion shows every section and sticker in place, untilted, with no steam. Respect `prefers-reduced-motion: reduce` by removing spatial motion (no mark slide, no press translate, no pane clip, no bag settle or reprint) while keeping active color/weight, saved/unsaved state, and a short fade for the pane.

### Named Rules
**The Flat Print Rule.** No floating card shadows. Depth is border + flat label face only. (Relaxed for web `/` in #70: tilt and heavier ink borders allowed, still no shadows.)

## Shapes

Clearly rounded label corners (16px radius) on bags, filter tags, partner cards, filled actions, the landing proof sheet, and the close panel — soft enough to read as rounded, not nearly square, and not pills. Logo slot uses a tighter 8px corner. Search is a bottom rule, not a rounded field. Borders are 1px ink at roughly 12–34% opacity, or solid accent/teal when selected/active. No pills (`rounded-full`), no soft white panels.

### Named Rules
**The Label Corner Rule.** Interactive print pieces use 16px corners or a straight underline — not nearly-square corners or pill chips. Logo slots use 8px.

## Components

### Buttons
- **Filled (primary action):** Orange `#D9793B` fill, ink text, 16px corners, min-height 44px (Add a cafe; Open the app on `/`). Title size (0.95rem, 700) on landing; same fill language in the app.
- **Outline retry:** Teal text and border on the shelf field.
- **Hover (fine pointer):** 1px inset ink mix on the orange fill — a press ring, not a lift.
- **Active / press:** Inset shadow mixing ink — a stamp press, not a lift. Landing Open also scales to 0.98.
- **Focus:** 2px teal outline with small offset.

### Chips
- **Style:** Printed filter tags — transparent fill, 1px ink-mix border (~22%), 16px radius, 44px tall, 0.75rem Kumbh Sans, Lucide icon + word.
- **Active:** Orange fill, ink text, bold weight, matching border.
- **State:** Horizontal scroll; one active filter at a time. Landing demo stamps (Near You / WiFi / Plugs) are the same tags; pressing one reprints the demo bag’s fact lines.

### Cards / Containers — Bag Label
- **Corner Style:** 16px
- **Background:** Flat warm white `#FAF8F5` (no tooth/stipple texture)
- **Border:** 1px ink at ~34% opacity; selected uses solid teal
- **Mast:** 40×40 logo slot (8px radius, same flat fill) left of the name — empty unless a real cafe logo exists (never the KapeDoko mark as a stand-in)
- **Internal structure:** Large ink name → optional Closed in brick `#8c3a2f` → origin → Hours / WiFi / Outlets (and Distance when known) as icon-plus-words; full-height right save spine with orange heart and orange fill when saved
- **No review control:** Do not add a "Review WiFi and outlets" link on the label
- **Shadow Strategy:** None at rest; settle + reprint motion on enter/filter change

### Inputs / Fields
- **Search:** Transparent field under a 1px ink-mix bottom rule; 46px tall; bold ink text (~0.95rem); muted ink placeholder; teal caret; focus thickens the underline to teal.
- **Focus:** No glow ring on search; outline buttons and chips use the 2px teal focus outline.

### Navigation
- **Style:** Four destinations — Home, Saved, Map, Profile — each a Lucide icon stacked above its word on flat shelf field `#F2F2F2`. Compact uses a light top hairline; the rail uses a light trailing hairline. A 2px orange (`--kd-accent` / `#D9793B`) mark sits on the active item and slides when the selection changes.
- **Default:** Ink icon + regular ~0.6875rem word; 44px hit targets.
- **Active:** Teal icon and bold word; orange mark on that item. Short stamp press on tap. No filled tab plates.
- **Placement:** Compact docks the menu to the bottom (Home / Saved / Profile). Medium and expanded use an 80px left rail on every `/app` route except onboarding.

### Wordmark
Raster lockup (`kapedoko-horizontal-text_dark.png`) at roughly 120×26. Home chrome places it on the right, beside the greeting. The landing sticky bar places it on the left, opposite Open the app. Do not replace the product name or invent a second wordmark style in UI type.

### Partner Placement
Shown when any cafe has `markerTier === 'promoted'` or `markerTier === 'partner'`; hidden when neither exists. A horizontal snap track sits between search and filters. Order is sponsored first (`promoted`, from active `shop_placements.kind = 'sponsored'`), then partners. Each card is a placement insert on matte stock `#FAF8F5`: a shared coffee-cup placeholder creative on the left whose ground color comes from CSS (orange `#D9793B` for sponsored, teal `#1F6F6B` for partner), a cream stamp on that creative (“Sponsored” in ink / “Partner” in teal), then the cafe name in ink and the address under it. When more than one placement is showing, `1 of N` counts the whole strip order. Bag labels under the filters stay without photos.

### Print Link
Teal `#1F6F6B`, 700, 1px underline with 3px offset. Title size (0.95rem) for Sign in, How it works, and Create an account; label size (0.75rem) in the landing footer. Focus is a 2px teal outline with 3px offset. Never orange text links on stock.

### Stamp Card Wallet (`/app/wallet`)

Owner art lives only inside the card face (1.586:1, 16px corners, 1px ink-mix border); everything around it stays the label system. Cards stack as ~56px peek strips separated by a flat shelf-colored cut line, not shadows. Tapping a card lifts it to the top with a short spring while the rest compact into a pile below; tapping it again or "Show back" flips it 180° on Y to the stamp grid, QR and short code. Vouchers are perforated tickets that tear open to reveal their QR; used or expired tickets go flat grey with no QR. Reduced motion removes the lift, pile slide and 3D rotation: cards jump into place and front/back crossfade in ~150ms. Each card is a button with `aria-expanded`; the flip control is a labelled button, never icon-only. The cashier counter (`/app/counter`) uses the same flat print language, with brick banners for refusals and an explicit confirm before any stamp or redemption.

### Landing Sticky Header
Shelf field `#F2F2F2`, 12% ink hairline, min-height 64px, 20px gutter. Wordmark left, Open the app right. How it works is a print link that appears from 600px. Sticky; not the Home greeting row and not the `/app` tab bar.

### Demo Bag
Landing-only proof of the bag label: matte stock, 16px corners, 34% ink border, 20px padding, no logo slot and no save spine. Name + origin, then Hours / WiFi / Outlets as icon-plus-words. Filter stamps above reprint those three lines with the same ~520ms vertical clip as Home. Caption under the bag stays quiet label type and states the sample is not a listed shop.

### Landing Sticker Sheet (web `/`, #70)
- **Phone stage:** `LandingPhone` — flat ink bezel, shelf screen with mini greeting, search rule, filter chips, and mini `LandingSampleBag`s. `aria-hidden`.
- **Stickers:** `LandingSticker` — die-cut label with peel corner, tone paper / accent / teal / ink, spring slap-on.
- **Filter spotlight:** WiFi / Plugs chips (`aria-pressed`, labels from `CAFE_FILTERS`, matching via `cafeMatchesFilter`) narrow 6 sample bags to 2 with a `TransitionGroup`; an `aria-live` stamp reads “6 → 2”.
- **Vibe spotlight:** `VibeSticker` grid (shared with the vibe modal) from the live vibe catalog, loaded when the section scrolls in, with a 6-sticker fallback; picking one reprints a sample bag's vibe row.
- **How it works:** three numbered orange stamps with doodles.
- **Proof:** trust line, a live “N cafes on the map” stamp (same `countApprovedShops` query as Home; hidden on error), city chips, owner claim, polaroid board. No invented numbers.
- **Close:** big orange stamp panel (ink text, ink button) repeating Open the app / Create an account; footer keeps Privacy and Sign in.
- **Shared extractions:** `vibe/VibeSticker.vue` (vibe modal + landing), `cafe/CafeAmenityStamp.vue` (CafeCard + landing sample bags).

## Do's and Don'ts

### Do:
- **Do** keep shelf field `#F2F2F2`, ink `#1c1917`, teal `#1F6F6B`, and orange `#D9793B` as the identity on shared chrome and Home.
- **Do** put ink on orange fills; use teal for focus, active tab labels, and brand chrome.
- **Do** keep bag-label faces flat `#FAF8F5` with no stipple; keep shelf and menu flat `#F2F2F2`.
- **Do** set UI type in Kumbh Sans (400/700) and keep cafe facts as icon-plus-words.
- **Do** treat each cafe as a bag label: logo slot, name, Closed when closed (brick), origin, then Hours / WiFi / Outlets.
- **Do** pair each menu destination with a Lucide icon and word; mark the active tab with an orange indicator and teal label.
- **Do** show partner placement only between search and filters when `markerTier === 'partner'`.
- **Do** set the web `/` offer in the persuade display clamp and reprint Hours / WiFi / Outlets when a landing filter stamp is pressed.
- **Do** keep landing links teal, underlined, and 700 — ink on orange for Open the app.

### Don't:
- **Don't** use orange as small text on cream stock (~2.8:1).
- **Don't** recolor the whole page or cafe names to teal — body reading stays ink.
- **Don't** use warm enamel `#f6f1e8` as the page field or bag-label face — labels use flat `#FAF8F5`.
- **Don't** revive Satoshi, condensed all-caps UI faces, white elevated cards, or the jeepney plate composition.
- **Don't** ship icon-only menu destinations or replace amenity facts with icon-only rows.
- **Don't** add a "Review WiFi and outlets" control on bag labels.
- **Don't** fill the logo slot with the KapeDoko mark or invent logos.
- **Don't** add drop shadows or pill chips to this identity (stickers on `/` included).
- **Don't** rename the product away from kapé DOKO / KapeDoko.
- **Don't** bring back the bag-stock tooth/stipple on labels, shelf, header, or bottom menu.
- **Don't** invent prices, ratings, or coverage claims as design system content.
- **Don't** carry the persuade display clamp into `/app` cafe names.
- **Don't** put a photo hero or a SaaS icon-card grid on web `/`. Polaroid stickers with royalty-free photos are fine; existing `public/assets/cafes/*` photos are not used on `/`.
- **Don't** serve the landing page inside native shells.
