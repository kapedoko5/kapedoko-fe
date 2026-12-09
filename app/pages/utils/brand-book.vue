<template>
  <IonPage class="landing-page brand-book-page">
    <div class="landing bb">
      <header class="bb-header">
        <div class="bb-wrap bb-header__bar">
          <NuxtLink to="/" class="bb-header__brand" aria-label="KapéDoko home">
            <img src="/assets/kapedoko-horizontal-text_dark.png" alt="" width="120" height="26" class="bb-header__wordmark">
          </NuxtLink>
          <span class="bb-header__tag">Brand book</span>
        </div>
        <nav class="bb-wrap bb-header__nav" aria-label="Brand book sections">
          <a
            v-for="section in sections"
            :key="section.id"
            :href="`#${section.id}`"
            class="bb-header__link"
            @click.prevent="scrollTo(section.id)"
          >{{ section.label }}</a>
        </nav>
      </header>

      <main class="bb-wrap bb-main">
        <!-- Intro -->
        <section id="intro" class="bb-intro" aria-labelledby="bb-intro-title">
          <div class="bb-intro__copy">
            <p class="bb-eyebrow"><span class="bb-eyebrow__stamp">For the marketing team</span></p>
            <h1 id="bb-intro-title">Print it like a coffee bag.</h1>
            <p class="lead">
              KapéDoko looks like specialty coffee labels on a cool off-white shelf: ink for reading,
              teal for the brand, orange for anything you can press. Everything on this page is read
              from the app's own tokens and components, so it stays true to what ships.
            </p>
            <ul class="bb-intro__facts">
              <li><strong>Name in text</strong> KapéDoko (or KapeDoko where accents break)</li>
              <li><strong>Wordmark</strong> kapé DOKO, always the artwork, never typed</li>
              <li><strong>Typeface</strong> Kumbh Sans, regular and bold</li>
              <li><strong>Feel</strong> flat print, tilted stickers, no drop shadows</li>
            </ul>
          </div>
          <div class="bb-intro__decor" aria-hidden="true">
            <div class="bb-intro__cup"><DoodleCup /></div>
            <LandingSticker class="bb-intro__sticker bb-intro__sticker--a" tone="accent" tilt="-6deg" :delay="150">
              <Wifi :size="16" :stroke-width="2.5" /> WiFi <Check :size="16" :stroke-width="3" />
            </LandingSticker>
            <LandingSticker class="bb-intro__sticker bb-intro__sticker--b" tone="teal" tilt="5deg" :delay="300">
              <Plug :size="16" :stroke-width="2.5" /> Plugs <Check :size="16" :stroke-width="3" />
            </LandingSticker>
            <LandingSticker class="bb-intro__sticker bb-intro__sticker--c" tilt="-2deg" :delay="450">
              <VolumeX :size="16" :stroke-width="2.5" /> Quiet corner
            </LandingSticker>
          </div>
        </section>

        <!-- Logo -->
        <section id="logo" class="bb-section" aria-labelledby="bb-logo-title">
          <header class="bb-section__head">
            <p class="bb-kicker">01</p>
            <h2 id="bb-logo-title">Logo</h2>
            <p class="lead">
              Teal artwork on light paper, white artwork on teal or ink. Use the files below as they are.
            </p>
          </header>

          <div class="bb-clear">
            <div class="bb-clear__stage">
              <div class="bb-clear__zone">
                <img src="/assets/kapedoko-horizontal-text_dark.png" alt="kapé DOKO horizontal wordmark" width="240" height="55">
              </div>
            </div>
            <ul class="bb-list">
              <li><strong>Clear space.</strong> Keep at least half the wordmark's height free on every side (the dashed box). This is a proposed rule; DESIGN.md does not set one yet.</li>
              <li><strong>Size.</strong> The landing header and Home chrome use the wordmark at 120 × 26 px. Do not go smaller for anything people need to read.</li>
              <li><strong>Placement.</strong> On the web it sits top left. In the app it sits top right, beside the greeting.</li>
              <li><strong>Never</strong> retype the name in Kumbh Sans as a logo, recolor it orange, stretch it, or add a shadow.</li>
              <li><strong>Never</strong> use the bean pin as a stand-in for a cafe's own logo.</li>
            </ul>
          </div>

          <ul class="bb-logos">
            <li v-for="logo in logos" :key="logo.id" class="bb-logo">
              <div class="bb-logo__preview" :class="`bb-logo__preview--${logo.surface}`">
                <img :src="logo.src" :alt="logo.name" :width="logo.width" :height="logo.height" loading="lazy">
              </div>
              <div class="bb-logo__meta">
                <h3>{{ logo.name }}</h3>
                <p>{{ logo.use }}</p>
                <p class="bb-mono">{{ logo.file }} · {{ logo.width }} × {{ logo.height }}</p>
                <a :href="logo.src" :download="logo.file" class="bb-logo__download">
                  <Download :size="16" :stroke-width="2.25" aria-hidden="true" />
                  Download<span class="visually-hidden"> {{ logo.name }}</span>
                </a>
              </div>
            </li>
          </ul>
        </section>

        <!-- Color -->
        <section id="color" class="bb-section" aria-labelledby="bb-color-title">
          <header class="bb-section__head">
            <p class="bb-kicker">02</p>
            <h2 id="bb-color-title">Color</h2>
            <p class="lead">Tap a swatch to copy its hex. Values are read live from the app's CSS variables.</p>
          </header>

          <div class="bb-color-groups">
            <div v-for="group in colorGroups" :key="group.id" class="bb-colors" :class="`bb-colors--${group.id}`">
              <div class="bb-colors__head">
                <h3>{{ group.title }}</h3>
                <p>{{ group.note }}</p>
              </div>
              <ul class="bb-swatches" :class="{ 'bb-swatches--legacy': group.id === 'legacy' }">
                <li v-for="color in group.colors" :key="color.cssVar" class="bb-swatch">
                  <button
                    type="button"
                    class="bb-swatch__chip"
                    :style="{ background: `var(${color.cssVar})`, color: color.onColor === 'ink' ? 'var(--kd-ink)' : 'var(--kd-stock)' }"
                    :aria-label="`Copy ${color.name} hex ${hexOf(color)}`"
                    @click="copy(hexOf(color), color.cssVar)"
                  >
                    <span class="bb-swatch__hex">{{ hexOf(color) }}</span>
                    <span class="bb-swatch__copy" aria-hidden="true">
                      <component :is="copied === color.cssVar ? Check : Copy" :size="14" :stroke-width="2.25" />
                      {{ copied === color.cssVar ? 'Copied' : 'Copy' }}
                    </span>
                  </button>
                  <div class="bb-swatch__meta">
                    <p class="bb-swatch__name">{{ color.name }}</p>
                    <p class="bb-mono">{{ color.cssVar }}</p>
                    <p v-if="color.aliases?.length" class="bb-swatch__alias">Also {{ color.aliases.join(', ') }}</p>
                    <p class="bb-swatch__role">{{ color.role }}</p>
                  </div>
                </li>
              </ul>
            </div>

            <div class="bb-colors bb-colors--mixes">
              <div class="bb-colors__head">
                <h3>Ink mixes</h3>
                <p>Rules and quiet text are ink mixed down, never a new gray.</p>
              </div>
              <ul class="bb-derived">
                <li v-for="mix in derived" :key="mix.cssVar" class="bb-derived__item">
                  <span class="bb-derived__chip" :style="{ background: `var(${mix.cssVar})` }" aria-hidden="true" />
                  <span>
                    <strong>{{ mix.name }}</strong>
                    <span class="bb-mono">{{ mix.cssVar }} · {{ mix.recipe }}</span>
                    <span class="bb-derived__role">{{ mix.role }}</span>
                  </span>
                </li>
                <li class="bb-derived__item">
                  <span class="bb-derived__chip" :style="{ background: CUP_PIN_FILL }" aria-hidden="true" />
                  <span>
                    <strong>Espresso (artwork only)</strong>
                    <span class="bb-mono">{{ CUP_PIN_FILL }} · not a token</span>
                    <span class="bb-derived__role">Fill of the big-chain map pin and the splash-screen logo.</span>
                  </span>
                </li>
              </ul>
            </div>
          </div>

          <p class="visually-hidden" aria-live="polite">{{ copyStatus }}</p>
        </section>

        <!-- Typography -->
        <section id="type" class="bb-section" aria-labelledby="bb-type-title">
          <header class="bb-section__head">
            <p class="bb-kicker">03</p>
            <h2 id="bb-type-title">Typography</h2>
            <p class="lead">One family does everything. Size and weight carry the hierarchy; case stays natural.</p>
          </header>

          <div class="bb-family">
            <p class="bb-family__aa" aria-hidden="true">Aa</p>
            <div class="bb-family__meta">
              <h3>Kumbh Sans</h3>
              <p>Google Fonts, variable weight 100–900 (YOPQ 300). Fallback: -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif.</p>
              <p><strong>Use 400 for reading and 700 for anything that needs to stand out.</strong> Other weights load but are not part of the system.</p>
              <p class="bb-mono">font-family: var(--font-body)</p>
            </div>
            <ul class="bb-weights" aria-label="Weight ramp">
              <li v-for="weight in weights" :key="weight" :class="{ 'is-system': weight === 400 || weight === 700 }">
                <span :style="{ fontWeight: weight }">Kape</span>
                <span class="bb-mono">{{ weight }}</span>
              </li>
            </ul>
          </div>

          <ol class="bb-scale">
            <li v-for="step in typeScale" :key="step.name" class="bb-scale__row">
              <div class="bb-scale__meta">
                <p class="bb-scale__name">{{ step.name }}</p>
                <p class="bb-mono">{{ step.token.startsWith('--') ? `var(${step.token})` : step.value }}</p>
                <p class="bb-mono">{{ step.weight }} · lh {{ step.lineHeight }}<template v-if="step.tracking"> · {{ step.tracking }}</template></p>
                <p class="bb-scale__use">{{ step.use }}</p>
              </div>
              <p
                class="bb-scale__sample"
                :style="{
                  fontSize: step.token.startsWith('--') ? `var(${step.token})` : step.value,
                  fontWeight: step.weight,
                  lineHeight: step.lineHeight,
                  letterSpacing: step.tracking ?? 'normal',
                }"
              >{{ step.sample }}</p>
            </li>
          </ol>

          <div class="bb-inuse">
            <p class="bb-inuse__label">In use</p>
            <p class="bb-inuse__headline">Plug in. Stay a while.</p>
            <p class="lead">Stamp WiFi and Plugs, and the shelf shows the cafes ready for your laptop and a long afternoon.</p>
            <p class="bb-inuse__body">
              Every cafe prints Hours, WiFi, and Outlets in words, plus its vibe. WiFi and outlets stay unconfirmed until enough reviews say so.
            </p>
          </div>
        </section>

        <!-- Shape & elevation -->
        <section id="shape" class="bb-section" aria-labelledby="bb-shape-title">
          <header class="bb-section__head">
            <p class="bb-kicker">04</p>
            <h2 id="bb-shape-title">Shape and elevation</h2>
            <p class="lead">Clearly rounded, never pills. Flat print: depth comes from ink borders and tilt, not blur.</p>
          </header>

          <h3 class="bb-sub">Corners</h3>
          <ul class="bb-tiles">
            <li v-for="radius in radii" :key="radius.name" class="bb-tile">
              <span class="bb-tile__shape" :style="{ borderRadius: radius.token.startsWith('--') ? `var(${radius.token})` : radius.value }" aria-hidden="true" />
              <strong>{{ radius.name }} · {{ radius.value }}</strong>
              <span class="bb-mono">{{ radius.token.startsWith('--') ? radius.token : 'literal' }}</span>
              <span class="bb-tile__note">{{ radius.use }}</span>
            </li>
          </ul>

          <h3 class="bb-sub">Borders</h3>
          <ul class="bb-tiles">
            <li v-for="border in borders" :key="border.name" class="bb-tile">
              <span class="bb-tile__shape bb-tile__shape--border" :style="{ border: border.css }" aria-hidden="true" />
              <strong>{{ border.name }}</strong>
              <span class="bb-mono">{{ border.note }}</span>
            </li>
          </ul>

          <h3 class="bb-sub">Elevation</h3>
          <ul class="bb-tiles">
            <li v-for="level in elevation" :key="level.name" class="bb-tile">
              <span v-if="level.name === 'Map pin'" class="bb-tile__pin" aria-hidden="true">
                <span class="bb-pin bb-pin--large" v-html="CUP_PIN_SVG" />
              </span>
              <span
                v-else
                class="bb-tile__shape bb-tile__shape--raise"
                :style="{ boxShadow: level.css }"
                aria-hidden="true"
              />
              <strong>{{ level.name }}</strong>
              <span class="bb-tile__note">{{ level.note }}</span>
            </li>
            <li class="bb-tile">
              <button type="button" class="bb-focus-demo">Tab to me</button>
              <strong>Focus</strong>
              <span class="bb-tile__note">2px teal outline with a 2–3px offset. Never a glow.</span>
            </li>
          </ul>

          <h3 class="bb-sub">Spacing</h3>
          <ul class="bb-space">
            <li v-for="space in spaceScale" :key="space.token">
              <span class="bb-mono">{{ space.token }}</span>
              <span class="bb-space__bar" :style="{ width: `var(${space.token})` }" aria-hidden="true" />
              <span class="bb-mono">{{ space.px }}px</span>
            </li>
          </ul>
        </section>

        <!-- Components -->
        <section id="components" class="bb-section" aria-labelledby="bb-components-title">
          <header class="bb-section__head">
            <p class="bb-kicker">05</p>
            <h2 id="bb-components-title">Components</h2>
            <p class="lead">The real pieces from the landing page and the app, rendered with their own styles.</p>
          </header>

          <div class="bb-board">
            <div id="buttons" class="bb-card">
              <h3>Buttons and links</h3>
              <div class="bb-row">
                <LandingOpen to="/utils/brand-book#buttons">Open the app</LandingOpen>
                <a href="#buttons" class="bb-print-link" @click.prevent>Sign in</a>
                <button type="button" class="bb-outline">Try again</button>
              </div>
              <div class="bb-row bb-row--ink">
                <button type="button" class="bb-ink-button">Open the app</button>
              </div>
              <p class="bb-card__note">Orange fill with ink text, 16px corners, 44px tall. Links are teal, bold, underlined. On an orange panel the button turns ink.</p>
            </div>

            <div class="bb-card">
              <h3>Filter chips</h3>
              <div class="bb-row" role="group" aria-label="Sample filters">
                <button
                  v-for="chip in chips"
                  :key="chip.id"
                  type="button"
                  class="bb-chip"
                  :class="{ 'is-on': activeChips.includes(chip.id) }"
                  :aria-pressed="activeChips.includes(chip.id)"
                  @click="toggleChip(chip.id)"
                >
                  <component :is="chip.icon" :size="16" :stroke-width="2.25" aria-hidden="true" />
                  {{ chip.label }}
                </button>
              </div>
              <p class="bb-card__note">Transparent, 22% ink border, orange icon. Pressed: orange fill, ink text, bold, a small tilt. Tap them.</p>
            </div>

            <div class="bb-card">
              <h3>Stamps and stickers</h3>
              <div class="bb-row bb-row--loose">
                <span class="bb-count-stamp">6 <span aria-hidden="true">→</span><span class="visually-hidden">narrowed to</span> 2</span>
                <span class="bb-num-stamp" aria-label="Step 1">1</span>
                <LandingSticker tone="paper" tilt="-4deg">Paper</LandingSticker>
                <LandingSticker tone="accent" tilt="3deg">Accent</LandingSticker>
                <LandingSticker tone="teal" tilt="-2deg">Teal</LandingSticker>
                <LandingSticker tone="ink" tilt="4deg">Ink</LandingSticker>
              </div>
              <div class="bb-row bb-row--loose">
                <CafeAmenityStamp noun="WiFi" :icon="Wifi" words="Yes" stamp="team" tilt="-1.4deg" aria="WiFi, yes" />
                <CafeAmenityStamp noun="Outlets" :icon="Plug" words="Not yet confirmed" stamp="unknown" soft tilt="1.6deg" aria="Outlets, not yet confirmed" />
              </div>
              <p class="bb-card__note">1.5px ink outline, a folded peel corner, ±1–8° tilt. Count stamps use 8px corners.</p>
            </div>

            <div class="bb-card">
              <h3>Map pins</h3>
              <ul class="bb-pins">
                <li>
                  <span class="bb-pin" v-html="LOCAL_PIN_SVG" />
                  <span>Local cafe</span>
                </li>
                <li>
                  <span class="bb-pin" v-html="CUP_PIN_SVG" />
                  <span>Big chain</span>
                </li>
                <li>
                  <span class="bb-pin bb-pin--selected"><img :src="KAPEDOKO_BEAN_PIN_SRC" alt="" width="40" height="44"></span>
                  <span>Selected</span>
                </li>
                <li>
                  <span class="bb-pin-stack">
                    <span class="bb-pin bb-pin--partner" v-html="CUP_PIN_SVG" />
                    <span class="bb-pin-label">Tasa &amp; Tala</span>
                  </span>
                  <span>Partner</span>
                </li>
                <li>
                  <span class="bb-pin" v-html="EVENT_PIN_SVG" />
                  <span>Event</span>
                </li>
                <li>
                  <span class="bb-pin-dot bb-pin-dot--local" />
                  <span>Zoomed out, local</span>
                </li>
                <li>
                  <span class="bb-pin-dot" />
                  <span>Zoomed out, chain</span>
                </li>
                <li>
                  <span class="bb-user-dot" />
                  <span>You</span>
                </li>
              </ul>
              <p class="bb-card__note">Local cafes (the default): teal rounded square, white cup, orange badge dot. Big chains: espresso circle, white cup. Both carry a white 3.2px ring. The map is the one place with a soft drop shadow.</p>
            </div>

            <div class="bb-card bb-card--wide">
              <h3>Doodles</h3>
              <ul class="bb-doodles">
                <li v-for="doodle in doodles" :key="doodle.name">
                  <span class="bb-doodles__art" aria-hidden="true"><component :is="doodle.component" /></span>
                  <span class="bb-mono">{{ doodle.name }}</span>
                </li>
              </ul>
              <p class="bb-card__note">Hand-drawn inline SVG in ink with an orange or teal accent. Decorative only, web only.</p>
            </div>

            <div class="bb-card bb-card--wide">
              <h3>Cards</h3>
              <div class="bb-cards">
                <LandingSampleBag :cafe="sampleCafe" :vibe="sampleVibe" />
                <div class="bb-step">
                  <span class="bb-num-stamp bb-step__num" aria-hidden="true">2</span>
                  <span class="bb-step__doodle" aria-hidden="true"><DoodlePlug /></span>
                  <p class="bb-step__title">Read the bag</p>
                  <p class="bb-step__body">Every cafe prints Hours, WiFi, and Outlets in words, plus its vibe.</p>
                </div>
              </div>
              <p class="bb-card__note">Bag label: matte stock face, 34% ink border, 16px corners, name in ink, facts as icon plus words. Sample cafes always say “Sample”.</p>
            </div>
          </div>
        </section>

        <!-- Iconography -->
        <section id="icons" class="bb-section" aria-labelledby="bb-icons-title">
          <header class="bb-section__head">
            <p class="bb-kicker">06</p>
            <h2 id="bb-icons-title">Iconography</h2>
            <p class="lead">Lucide, stroke width 2.25, round caps. Icons sit beside words; they never replace them.</p>
          </header>
          <ul class="bb-icons">
            <li v-for="icon in icons" :key="icon.name">
              <component :is="icon.component" :size="24" :stroke-width="2.25" aria-hidden="true" />
              <span class="bb-mono">{{ icon.name }}</span>
            </li>
          </ul>
          <ul class="bb-list bb-list--cols">
            <li><strong>15px</strong> beside Hours, WiFi, and Outlets on a bag label, in orange.</li>
            <li><strong>16px</strong> inside chips and stickers.</li>
            <li><strong>22px</strong> in the tab bar, ink at rest and teal when active, always with its word.</li>
            <li><strong>2.5–3</strong> stroke only for tiny checks and mini sizes.</li>
          </ul>
        </section>

        <!-- Voice -->
        <section id="voice" class="bb-section" aria-labelledby="bb-voice-title">
          <header class="bb-section__head">
            <p class="bb-kicker">07</p>
            <h2 id="bb-voice-title">Voice and tone</h2>
            <p class="lead">A friend who already checked the WiFi. Short sentences, real facts, a little play.</p>
          </header>

          <ul class="bb-traits">
            <li v-for="trait in traits" :key="trait.name">
              <h3>{{ trait.name }}</h3>
              <p>{{ trait.body }}</p>
            </li>
          </ul>

          <h3 class="bb-sub">Headlines that shipped</h3>
          <ul class="bb-headlines">
            <li v-for="line in headlines" :key="line">{{ line }}</li>
          </ul>

          <h3 class="bb-sub">Say this, not that</h3>
          <ul class="bb-pairs">
            <li v-for="pair in voicePairs" :key="pair.do" class="bb-pair">
              <p class="bb-pair__do"><span class="bb-verdict bb-verdict--do">Do</span> {{ pair.do }}</p>
              <p class="bb-pair__dont"><span class="bb-verdict bb-verdict--dont">Don't</span> <s>{{ pair.dont }}</s></p>
              <p class="bb-pair__why">{{ pair.why }}</p>
            </li>
          </ul>
        </section>

        <!-- Color usage -->
        <section id="usage" class="bb-section" aria-labelledby="bb-usage-title">
          <header class="bb-section__head">
            <p class="bb-kicker">08</p>
            <h2 id="bb-usage-title">Color do's and don'ts</h2>
            <p class="lead">Orange is a fill, not a text color. Ink sits on orange. Reading stays ink.</p>
          </header>
          <ul class="bb-usage">
            <li v-for="pair in colorUsage" :key="pair.label" class="bb-usage__item" :class="`is-${pair.verdict}`">
              <div class="bb-usage__sample" :style="{ background: `var(${pair.bgVar})`, color: `var(${pair.fgVar})` }">
                <span class="bb-usage__big">Good seat</span>
                <span class="bb-usage__small">Hours 7am – 10pm</span>
              </div>
              <div class="bb-usage__meta">
                <p>
                  <span class="bb-verdict" :class="`bb-verdict--${pair.verdict}`">{{ pair.verdict === 'do' ? 'Do' : "Don't" }}</span>
                  <strong>{{ pair.label }}</strong>
                </p>
                <p class="bb-mono">{{ pair.ratio }}:1 · {{ pair.ratio >= AA_TEXT ? 'passes' : 'fails' }} AA</p>
                <p class="bb-usage__note">{{ pair.note }}</p>
              </div>
            </li>
          </ul>
          <ul class="bb-list">
            <li><strong>Do</strong> keep the page on shelf and cards on matte stock.</li>
            <li><strong>Don't</strong> tint whole pages or cafe names teal. Teal is chrome and links.</li>
            <li><strong>Don't</strong> use the old warm enamel as a background, or add blur shadows to print pieces.</li>
          </ul>
        </section>
      </main>

      <footer class="bb-foot">
        <div class="bb-wrap bb-foot__bar">
          <p>Source: tokens.css, hallmark/tokens.css, DESIGN.md, and the landing components.</p>
          <span class="bb-foot__links">
            <NuxtLink to="/utils/generate-components">Generate components</NuxtLink>
            <NuxtLink to="/">Back to KapéDoko</NuxtLink>
          </span>
        </div>
      </footer>
    </div>
  </IonPage>
</template>

<script lang="ts" setup>
import { IonPage } from '@ionic/vue'
import {
  Armchair,
  BadgeCheck,
  Calendar,
  Check,
  Clock,
  Coffee,
  Copy,
  Download,
  Heart,
  House,
  Map as MapIcon,
  MapPin,
  Navigation,
  Plug,
  Search,
  Sparkles,
  Unplug,
  User,
  VolumeX,
  Wallet,
  Wifi,
  WifiOff,
} from 'lucide-vue-next'
import CafeAmenityStamp from '~/components/cafe/CafeAmenityStamp.vue'
import LandingOpen from '~/components/landing/LandingOpen.vue'
import LandingSampleBag from '~/components/landing/LandingSampleBag.vue'
import LandingSticker from '~/components/landing/LandingSticker.vue'
import DoodleArrow from '~/components/landing/doodles/DoodleArrow.vue'
import DoodleCup from '~/components/landing/doodles/DoodleCup.vue'
import DoodlePlug from '~/components/landing/doodles/DoodlePlug.vue'
import DoodleSteam from '~/components/landing/doodles/DoodleSteam.vue'
import DoodleWifi from '~/components/landing/doodles/DoodleWifi.vue'
import splashLogo from '~/assets/css/logos/kapedoko-logo-typography.svg'
import { LANDING_FALLBACK_VIBES, LANDING_SAMPLE_CAFES } from '~/data/landing-samples'
import {
  AA_TEXT,
  BORDERS,
  BRAND_COLOR_GROUPS,
  BRAND_COLORS,
  COLOR_USAGE,
  DERIVED_COLORS,
  ELEVATION,
  HEADLINES,
  LOGO_ASSETS,
  RADII,
  SPACE_SCALE,
  TYPE_SCALE,
  VOICE_PAIRS,
  VOICE_TRAITS,
  normalizeHex,
  pairContrast,
  type BrandColor,
} from '~/utils/brand-book'
import { KAPEDOKO_BEAN_PIN_SRC } from '~/utils/logo'
import { CUP_PIN_FILL, CUP_PIN_SVG, EVENT_PIN_SVG, LOCAL_PIN_SVG } from '~/utils/map-pins'

useHead({
  title: 'Brand book — KapéDoko',
  meta: [
    { name: 'robots', content: 'noindex, nofollow' },
    { name: 'description', content: 'KapéDoko colors, type, logo, components, and voice for the marketing team.' },
  ],
})

useAppTabBar('hide')

const sections = [
  { id: 'logo', label: 'Logo' },
  { id: 'color', label: 'Color' },
  { id: 'type', label: 'Type' },
  { id: 'shape', label: 'Shape' },
  { id: 'components', label: 'Components' },
  { id: 'icons', label: 'Icons' },
  { id: 'voice', label: 'Voice' },
  { id: 'usage', label: 'Do and don\'t' },
]

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const scrollTo = (id: string) => {
  const node = document.getElementById(id)
  if (!node) return
  node.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
  node.setAttribute('tabindex', '-1')
  node.focus({ preventScroll: true })
}

/* Logo */
const fileName = (src: string) => src.split('/').pop() ?? src
const logos = [
  ...LOGO_ASSETS,
  {
    id: 'splash',
    name: 'Splash lockup, espresso',
    src: splashLogo,
    width: 140,
    height: 97,
    surface: 'light' as const,
    use: 'Loading screen. The only lockup drawn in espresso instead of teal.',
  },
].map((logo) => ({ ...logo, file: logo.id === 'splash' ? 'kapedoko-logo-typography.svg' : fileName(logo.src) }))

/* Color */
const liveHex = ref<Record<string, string>>({})

onMounted(() => {
  const styles = getComputedStyle(document.documentElement)
  const next: Record<string, string> = {}
  for (const color of BRAND_COLORS) {
    const value = normalizeHex(styles.getPropertyValue(color.cssVar))
    if (value) next[color.cssVar] = value
  }
  liveHex.value = next
})

const hexOf = (color: BrandColor) => liveHex.value[color.cssVar] ?? color.hex

const colorGroups = BRAND_COLOR_GROUPS.map((group) => ({
  ...group,
  colors: BRAND_COLORS.filter((color) => color.group === group.id),
}))
const derived = DERIVED_COLORS

const copied = ref<string | null>(null)
const copyStatus = ref('')
let copiedTimer: ReturnType<typeof setTimeout> | undefined

const writeClipboard = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  }
}

const copy = async (text: string, key: string) => {
  const ok = await writeClipboard(text)
  copyStatus.value = ok ? `Copied ${text}` : `Could not copy. The value is ${text}`
  copied.value = ok ? key : null
  if (copiedTimer) clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => { copied.value = null }, 1600)
}

onBeforeUnmount(() => {
  if (copiedTimer) clearTimeout(copiedTimer)
})

/* Type & shape */
const weights = [100, 200, 300, 400, 500, 600, 700, 800, 900]
const typeScale = TYPE_SCALE
const radii = RADII
const borders = BORDERS
const elevation = ELEVATION
const spaceScale = SPACE_SCALE

/* Components */
const chips = [
  { id: 'near', label: 'Near You', icon: Navigation },
  { id: 'wifi', label: 'WiFi', icon: Wifi },
  { id: 'plugs', label: 'Plugs', icon: Plug },
]
const activeChips = ref<string[]>(['wifi'])
const toggleChip = (id: string) => {
  activeChips.value = activeChips.value.includes(id)
    ? activeChips.value.filter((item) => item !== id)
    : [...activeChips.value, id]
}

const sampleCafe = LANDING_SAMPLE_CAFES[0]!
const sampleVibe = LANDING_FALLBACK_VIBES[0]!

const doodles = [
  { name: 'DoodleCup', component: DoodleCup },
  { name: 'DoodlePlug', component: DoodlePlug },
  { name: 'DoodleWifi', component: DoodleWifi },
  { name: 'DoodleSteam', component: DoodleSteam },
  { name: 'DoodleArrow', component: DoodleArrow },
]

const icons = [
  { name: 'House', component: House },
  { name: 'Heart', component: Heart },
  { name: 'Map', component: MapIcon },
  { name: 'User', component: User },
  { name: 'Sparkles', component: Sparkles },
  { name: 'Search', component: Search },
  { name: 'Navigation', component: Navigation },
  { name: 'MapPin', component: MapPin },
  { name: 'Clock', component: Clock },
  { name: 'Wifi', component: Wifi },
  { name: 'WifiOff', component: WifiOff },
  { name: 'Plug', component: Plug },
  { name: 'Unplug', component: Unplug },
  { name: 'Armchair', component: Armchair },
  { name: 'Wallet', component: Wallet },
  { name: 'Coffee', component: Coffee },
  { name: 'Calendar', component: Calendar },
  { name: 'BadgeCheck', component: BadgeCheck },
  { name: 'VolumeX', component: VolumeX },
  { name: 'Check', component: Check },
]

/* Voice & usage */
const traits = VOICE_TRAITS
const headlines = HEADLINES
const voicePairs = VOICE_PAIRS
const colorUsage = COLOR_USAGE.map((pair) => ({ ...pair, ratio: pairContrast(pair) }))
</script>

<style scoped>
/* The app has no dark theme yet (tokens.css only defines light values), so the brand book stays light like `/`. */
.bb {
  color-scheme: light;
  --bb-max: 72rem;
  --gutter: 16px;
}

@media (min-width: 600px) {
  .bb { --gutter: 20px; }
}

@media (min-width: 840px) {
  .bb { --gutter: 40px; }
}

.bb-wrap {
  width: 100%;
  max-width: var(--bb-max);
  margin-inline: auto;
  padding-inline: var(--gutter);
}

.bb-mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.75rem;
  line-height: 1.4;
  color: var(--color-ink-2);
  overflow-wrap: anywhere;
}

/* Header */
.bb-header {
  position: sticky;
  top: 0;
  z-index: var(--z-sticky-nav);
  background: var(--color-paper);
  border-bottom: var(--rule-hair) solid var(--color-rule-2);
}

.bb-header__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
  min-height: 56px;
  padding-top: max(var(--space-xs), env(safe-area-inset-top));
}

.landing .bb-header__brand {
  display: flex;
  align-items: center;
  min-height: 44px;
  text-decoration: none;
}

.bb-header__wordmark {
  display: block;
  width: 120px;
  height: 26px;
  object-fit: contain;
  object-position: left center;
}

.bb-header__tag {
  padding: 4px 10px;
  border: 1.5px solid var(--color-ink);
  border-radius: var(--radius-logo);
  background: var(--color-accent);
  color: var(--color-accent-ink);
  font-size: var(--text-sm);
  font-weight: 700;
  rotate: 2deg;
}

.bb-header__nav {
  display: flex;
  gap: var(--space-2xs);
  overflow-x: auto;
  padding-block: var(--space-2xs) var(--space-xs);
  scrollbar-width: none;
}

.bb-header__nav::-webkit-scrollbar { display: none; }

.landing a.bb-header__link {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  min-height: 36px;
  padding: 0 var(--space-sm);
  border: 1px solid color-mix(in srgb, var(--color-ink) 22%, transparent);
  border-radius: var(--radius-card);
  color: var(--color-ink);
  font-size: var(--text-sm);
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;
}

@media (hover: hover) and (pointer: fine) {
  .landing a.bb-header__link:hover {
    border-color: var(--color-accent);
    background: var(--color-accent);
  }
}

/* Main */
.bb-main { padding-bottom: var(--space-2xl); }

.bb-main section { scroll-margin-top: 112px; }
.bb-main section:focus { outline: none; }

.bb-intro {
  display: grid;
  gap: var(--space-xl);
  padding-block: var(--space-xl) var(--space-2xl);
}

.bb-eyebrow { margin-bottom: var(--space-md) !important; }

.bb-eyebrow__stamp {
  display: inline-block;
  padding: 4px 10px;
  border: 1.5px solid var(--color-ink);
  border-radius: var(--radius-logo);
  background: var(--color-paper-2);
  font-size: var(--text-sm);
  font-weight: 700;
  rotate: -2deg;
}

.bb-intro .lead { margin-top: var(--space-md); }

.bb-intro__facts {
  display: grid;
  gap: var(--space-xs);
  margin: var(--space-lg) 0 0;
  padding: 0;
  list-style: none;
}

.bb-intro__facts li {
  display: grid;
  gap: 2px;
  padding: var(--space-sm) var(--space-md);
  border: 1px solid color-mix(in srgb, var(--color-ink) 34%, transparent);
  border-radius: var(--radius-card);
  background: var(--color-paper-2);
}

.bb-intro__facts strong {
  font-size: var(--text-xs);
  color: var(--color-ink-2);
}

.bb-intro__decor {
  position: relative;
  min-height: 200px;
}

.bb-intro__cup { position: absolute; top: 12px; left: 50%; width: 120px; translate: -50% 0; rotate: 6deg; }
.bb-intro__sticker { position: absolute; }
.bb-intro__sticker--a { top: 8px; left: 0; }
.bb-intro__sticker--b { top: 70px; right: 8px; }
.bb-intro__sticker--c { bottom: 8px; left: 12%; }

@media (min-width: 840px) {
  .bb-intro {
    grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
    align-items: center;
    padding-block: var(--space-2xl) var(--space-3xl);
  }
  .bb-intro__facts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .bb-intro__decor { min-height: 280px; }
  .bb-intro__cup { width: 160px; top: 40px; }
}

/* Sections */
.bb-section {
  padding-block: var(--space-2xl);
  border-top: 1px solid var(--color-rule-2);
}

.bb-section__head { margin-bottom: var(--space-xl); }
.bb-section__head .lead { margin-top: var(--space-sm); }

.bb-kicker {
  margin-bottom: var(--space-xs) !important;
  color: var(--color-ink-2);
  font-size: var(--text-sm);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.landing h3,
.bb-sub {
  max-width: none;
  font-size: var(--text-lg);
  letter-spacing: -0.02em;
  line-height: 1.2;
}

.bb-sub { margin: var(--space-xl) 0 var(--space-md); }

.bb-list {
  display: grid;
  gap: var(--space-xs);
  margin: 0;
  padding-left: 1.1rem;
}

.bb-list--cols { margin-top: var(--space-lg); }

@media (min-width: 840px) {
  .bb-list--cols { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: var(--space-xl); }
}

/* Logo */
.bb-clear {
  display: grid;
  gap: var(--space-lg);
  margin-bottom: var(--space-xl);
}

.bb-clear__stage {
  display: grid;
  place-items: center;
  padding: var(--space-xl) var(--space-md);
  border: 1px solid color-mix(in srgb, var(--color-ink) 34%, transparent);
  border-radius: var(--radius-card);
  background: var(--color-paper-2);
}

.bb-clear__zone {
  /* Half the wordmark's rendered height on every side. */
  --mark-h: clamp(36px, 12vw, 55px);
  padding: calc(var(--mark-h) / 2);
  outline: 1.5px dashed var(--color-accent);
  outline-offset: 0;
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
}

.bb-clear__zone img {
  display: block;
  width: auto;
  height: var(--mark-h);
  background: var(--color-paper-2);
}

@media (min-width: 840px) {
  .bb-clear { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: center; }
}

.bb-logos {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-md);
  margin: 0;
  padding: 0;
  list-style: none;
}

@media (min-width: 600px) {
  .bb-logos { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (min-width: 1100px) {
  .bb-logos { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}

.bb-logo {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--color-ink) 34%, transparent);
  border-radius: var(--radius-card);
  background: var(--color-paper-2);
}

.bb-logo__preview {
  display: grid;
  place-items: center;
  height: 140px;
  padding: var(--space-lg);
  border-bottom: 1px solid var(--color-rule-2);
}

.bb-logo__preview--light { background: var(--color-paper); }
.bb-logo__preview--dark { background: var(--kd-primary); }

.bb-logo__preview img {
  width: auto;
  max-width: 100%;
  height: auto;
  max-height: 72px;
  object-fit: contain;
}

.bb-logo__meta {
  display: grid;
  gap: var(--space-2xs);
  padding: var(--space-md);
}

.bb-logo__meta p { font-size: var(--text-sm); line-height: 1.4; }

.landing a.bb-logo__download {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  justify-self: start;
  min-height: 44px;
  font-size: var(--text-sm);
}

/* Color */
.bb-color-groups {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-xl);
}

@media (min-width: 600px) {
  .bb-color-groups { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: var(--space-md); }
  .bb-color-groups > .bb-colors:not(.bb-colors--primary, .bb-colors--accent) { grid-column: 1 / -1; }
}

.bb-colors__head { margin-bottom: var(--space-md); }
.bb-colors__head p { margin-top: 2px; color: var(--color-ink-2); font-size: var(--text-sm); }

.bb-swatches {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
  gap: var(--space-md);
  margin: 0;
  padding: 0;
  list-style: none;
}

.bb-swatch {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--color-ink) 34%, transparent);
  border-radius: var(--radius-card);
  background: var(--color-paper-2);
}

.bb-swatch__chip {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: flex-start;
  min-height: 112px;
  padding: var(--space-sm) var(--space-md);
  border: 0;
  border-bottom: 1px solid var(--color-rule-2);
  font: inherit;
  text-align: left;
  cursor: copy;
}

.bb-swatch__chip:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -4px;
  border-radius: 12px;
}

.bb-swatch__hex {
  font-size: var(--text-lg);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.bb-swatch__copy {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--text-xs);
  font-weight: 700;
  opacity: 0.85;
}

.bb-swatch__meta {
  display: grid;
  gap: 2px;
  padding: var(--space-sm) var(--space-md) var(--space-md);
}

.bb-swatch__name { font-weight: 700; }
.bb-swatch__alias { color: var(--color-ink-2); font-size: var(--text-xs); overflow-wrap: anywhere; }
.bb-swatch__role { margin-top: 4px !important; font-size: var(--text-sm); line-height: 1.4; }

.bb-swatches--legacy .bb-swatch__chip { min-height: 72px; }

.bb-derived {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
  gap: var(--space-sm);
  margin: 0;
  padding: 0;
  list-style: none;
}

.bb-derived__item {
  display: flex;
  align-items: flex-start;
  gap: var(--space-sm);
  padding: var(--space-sm);
  border: 1px solid var(--color-rule-2);
  border-radius: var(--radius-card);
  background: var(--color-paper-2);
}

.bb-derived__item > span:last-child { display: grid; gap: 2px; min-width: 0; }

.bb-derived__chip {
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  border: 1px solid var(--color-rule-2);
  border-radius: var(--radius-logo);
}

.bb-derived__role { font-size: var(--text-sm); line-height: 1.4; }

/* Type */
.bb-family {
  display: grid;
  gap: var(--space-lg);
  padding: var(--space-lg);
  border: 1px solid color-mix(in srgb, var(--color-ink) 34%, transparent);
  border-radius: var(--radius-card);
  background: var(--color-paper-2);
}

.bb-family__aa {
  font-size: clamp(5rem, 18vw, 9rem);
  font-weight: 700;
  line-height: 0.9;
  letter-spacing: -0.04em;
}

.bb-family__meta { display: grid; gap: var(--space-xs); }
.bb-family__meta h3 { font-size: var(--text-xl); }

.bb-weights {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(72px, 1fr));
  gap: var(--space-xs);
  margin: 0;
  padding: 0;
  list-style: none;
}

.bb-weights li {
  display: grid;
  gap: 2px;
  padding: var(--space-xs);
  border-radius: var(--radius-logo);
  color: var(--color-muted);
  font-size: var(--text-lg);
}

.bb-weights li.is-system {
  outline: 1.5px solid var(--color-ink);
  background: var(--color-paper);
  color: var(--color-ink);
}

@media (min-width: 840px) {
  .bb-family { grid-template-columns: auto minmax(0, 1fr); align-items: center; }
  .bb-weights { grid-column: 1 / -1; grid-template-columns: repeat(9, minmax(0, 1fr)); }
}

.bb-scale {
  margin: var(--space-xl) 0 0;
  padding: 0;
  list-style: none;
}

.bb-scale__row {
  display: grid;
  gap: var(--space-sm);
  padding-block: var(--space-md);
  border-bottom: 1px solid var(--color-rule-2);
}

.bb-scale__meta { display: grid; gap: 2px; align-content: start; }
.bb-scale__name { font-weight: 700; }
.bb-scale__use { font-size: var(--text-sm); color: var(--color-ink-2); }
.bb-scale__sample { min-width: 0; overflow-wrap: break-word; text-wrap: balance; }

@media (min-width: 840px) {
  .bb-scale__row { grid-template-columns: 240px minmax(0, 1fr); column-gap: var(--space-xl); align-items: baseline; }
}

.bb-inuse {
  margin-top: var(--space-xl);
  padding: var(--space-xl) var(--space-lg);
  border: 2px solid var(--color-ink);
  border-radius: var(--radius-card);
  background: var(--color-paper-2);
}

.bb-inuse__label { color: var(--color-ink-2); font-size: var(--text-sm); font-weight: 700; }

.bb-inuse__headline {
  max-width: 16ch;
  margin-top: var(--space-xs) !important;
  font-size: var(--text-section);
  font-weight: 700;
  line-height: 1.06;
  letter-spacing: var(--tracking-display);
}

.bb-inuse .lead { margin-top: var(--space-sm); }
.bb-inuse__body { margin-top: var(--space-sm) !important; max-width: 60ch; }

/* Shape */
.bb-tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr));
  gap: var(--space-md);
  margin: 0;
  padding: 0;
  list-style: none;
}

.bb-tile {
  display: grid;
  gap: 4px;
  align-content: start;
  padding: var(--space-md);
  border: 1px solid var(--color-rule-2);
  border-radius: var(--radius-card);
  background: var(--color-paper);
}

.bb-tile__shape {
  display: block;
  width: 100%;
  height: 72px;
  margin-bottom: var(--space-xs);
  border: 1.5px solid var(--color-ink);
  background: var(--color-paper-2);
}

.bb-tile__shape--border { border-radius: var(--radius-card); }
.bb-tile__shape--raise { border: 1px solid color-mix(in srgb, var(--color-ink) 34%, transparent); border-radius: var(--radius-card); }
.bb-tile__pin { display: grid; place-items: center; height: 72px; margin-bottom: var(--space-xs); }
.bb-pin.bb-pin--large { width: 52px; height: 52px; }

.bb-tile__note { font-size: var(--text-sm); line-height: 1.4; }

.bb-focus-demo {
  min-height: 72px;
  margin-bottom: var(--space-xs);
  border: 1px solid color-mix(in srgb, var(--color-ink) 22%, transparent);
  border-radius: var(--radius-card);
  background: var(--color-paper-2);
  color: var(--color-ink);
  font-weight: 700;
  cursor: pointer;
}

.bb-focus-demo:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.bb-space {
  display: grid;
  max-width: 40rem;
  gap: var(--space-xs);
  margin: 0;
  padding: 0;
  list-style: none;
}

.bb-space li {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr) 40px;
  align-items: center;
  gap: var(--space-sm);
}

.bb-space__bar {
  display: block;
  max-width: 100%;
  height: 16px;
  border-radius: 4px;
  background: var(--color-accent);
}

/* Components */
.bb-board {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-md);
}

@media (min-width: 840px) {
  .bb-board { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .bb-card--wide { grid-column: 1 / -1; }
}

.bb-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  min-width: 0;
  padding: var(--space-lg);
  border: 1px solid color-mix(in srgb, var(--color-ink) 34%, transparent);
  border-radius: var(--radius-card);
  background: var(--color-paper);
  scroll-margin-top: 112px;
}

.bb-card__note { margin-top: auto !important; color: var(--color-ink-2); font-size: var(--text-sm); line-height: 1.45; }

.bb-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-sm) var(--space-md);
}

.bb-row--loose { gap: var(--space-md); padding-block: var(--space-2xs); }

.bb-row--ink {
  padding: var(--space-md);
  border: 2px solid var(--color-ink);
  border-radius: var(--radius-card);
  background: var(--color-accent);
}

.landing a.bb-print-link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  font-size: var(--text-title);
}

.bb-outline,
.bb-ink-button {
  min-height: 44px;
  padding: 0 var(--space-md);
  border-radius: var(--radius-card);
  font: inherit;
  font-size: var(--text-title);
  font-weight: 700;
  cursor: pointer;
}

.bb-outline {
  border: 1px solid var(--color-focus);
  background: transparent;
  color: var(--color-focus);
}

.bb-ink-button {
  border: 1px solid var(--color-ink);
  background: var(--color-ink);
  color: var(--color-paper-2);
}

.bb-outline:focus-visible,
.bb-ink-button:focus-visible,
.bb-chip:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.bb-ink-button:focus-visible { outline-color: var(--color-ink); }

.bb-outline:active,
.bb-ink-button:active {
  box-shadow: inset 0 3px 0 color-mix(in srgb, var(--color-ink) 35%, transparent);
}

/* Mirrors .landing-filter__chip in LandingFilterSpotlight. */
.bb-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 var(--space-md);
  border: 1px solid color-mix(in srgb, var(--color-ink) 22%, transparent);
  border-radius: var(--radius-card);
  background: transparent;
  color: var(--color-ink);
  font: inherit;
  font-size: var(--text-md);
  font-weight: 400;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: background-color var(--dur-short) var(--ease-out), rotate var(--dur-short) cubic-bezier(0.34, 1.56, 0.64, 1);
}

.bb-chip :deep(svg) { color: var(--color-accent); }

.bb-chip.is-on {
  border-color: var(--color-accent);
  background: var(--color-accent);
  color: var(--color-accent-ink);
  font-weight: 700;
  rotate: -2deg;
}

.bb-chip.is-on :deep(svg) { color: var(--color-accent-ink); }

@media (hover: hover) and (pointer: fine) {
  .bb-chip:hover { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-ink) 18%, transparent); }
}

.bb-chip:active { box-shadow: inset 0 3px 0 color-mix(in srgb, var(--color-ink) 35%, transparent); }

/* Mirrors .landing-filter__count-stamp and .landing-how__num. */
.bb-count-stamp {
  display: inline-block;
  padding: 4px 10px;
  border: 1.5px solid var(--color-ink);
  border-radius: 8px;
  background: var(--color-paper-2);
  font-size: var(--text-lg);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  rotate: 2deg;
}

.bb-num-stamp {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 1.5px solid var(--color-ink);
  border-radius: 50% 46% 52% 44%;
  background: var(--color-accent);
  color: var(--color-accent-ink);
  font-size: var(--text-lg);
  font-weight: 700;
  rotate: -10deg;
}

/* Mirrors the .kd-cafe-pin rules in KapeMap.client.vue. */
.bb-pins {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(88px, 1fr));
  gap: var(--space-md);
  margin: 0;
  padding: var(--space-md);
  border-radius: var(--radius-card);
  background:
    repeating-linear-gradient(0deg, var(--color-rule-2) 0 1px, transparent 1px 28px),
    repeating-linear-gradient(90deg, var(--color-rule-2) 0 1px, transparent 1px 28px),
    var(--color-paper-2);
  list-style: none;
}

.bb-pins li {
  display: grid;
  justify-items: center;
  align-content: end;
  gap: var(--space-xs);
  min-height: 96px;
  font-size: var(--text-xs);
  font-weight: 700;
}

.bb-pin {
  display: block;
  width: 36px;
  height: 36px;
  filter: drop-shadow(0 3px 5px var(--kd-shadow));
}

.bb-pin :deep(svg),
.bb-pin img { display: block; width: 100%; height: 100%; object-fit: contain; }

.bb-pin--selected { width: 40px; height: 44px; filter: drop-shadow(0 4px 8px var(--kd-shadow)); }
.bb-pin--partner { width: 44px; height: 44px; }

.bb-pin-stack { display: flex; flex-direction: column; align-items: center; }

.bb-pin-label {
  max-width: 88px;
  margin-top: 3px;
  padding: 2px 6px;
  overflow: hidden;
  border-radius: 4px;
  background: var(--kd-white);
  color: var(--kd-ink);
  font-size: 10px;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
  text-overflow: ellipsis;
  box-shadow: 0 2px 6px var(--kd-shadow);
}

.bb-pin-dot,
.bb-user-dot {
  display: block;
  border: 2px solid var(--kd-white);
  border-radius: 999px;
  background: var(--kd-accent);
  box-shadow: 0 2px 6px var(--kd-shadow);
}

.bb-pin-dot { width: 10px; height: 10px; }

.bb-pin-dot--local {
  width: 11px;
  height: 11px;
  border-radius: 3px;
  background: var(--kd-primary);
}

.bb-user-dot {
  width: 14px;
  height: 14px;
  outline: 8px solid color-mix(in srgb, var(--kd-accent) 25%, transparent);
}

.bb-doodles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(88px, 1fr));
  gap: var(--space-md);
  margin: 0;
  padding: 0;
  list-style: none;
}

.bb-doodles li { display: grid; justify-items: center; gap: var(--space-xs); }
.bb-doodles__art { width: 64px; }

.bb-cards {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-lg);
  align-items: start;
}

@media (min-width: 600px) {
  .bb-cards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

/* Mirrors .landing-how__step. */
.bb-step {
  position: relative;
  display: grid;
  gap: var(--space-xs);
  margin-top: 14px;
  padding: var(--space-xl) var(--space-lg) var(--space-lg);
  border: 1px solid color-mix(in srgb, var(--color-ink) 34%, transparent);
  border-radius: var(--radius-card);
  background: var(--color-paper-2);
  rotate: 1.2deg;
}

.bb-step__num { position: absolute; top: -14px; left: -6px; }
.bb-step__doodle { width: 72px; }
.bb-step__title { font-size: var(--text-xl); font-weight: 700; line-height: 1.1; letter-spacing: var(--tracking-display); }
.bb-step__body { line-height: 1.45; }

/* Icons */
.bb-icons {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
  gap: var(--space-xs);
  margin: 0;
  padding: 0;
  list-style: none;
}

.bb-icons li {
  display: grid;
  justify-items: center;
  gap: var(--space-xs);
  padding: var(--space-md) var(--space-xs);
  border: 1px solid var(--color-rule-2);
  border-radius: var(--radius-card);
  background: var(--color-paper-2);
  color: var(--color-ink);
}

/* Voice */
.bb-traits {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr));
  gap: var(--space-md);
  margin: 0;
  padding: 0;
  list-style: none;
}

.bb-traits li {
  padding: var(--space-lg);
  border: 1px solid color-mix(in srgb, var(--color-ink) 34%, transparent);
  border-radius: var(--radius-card);
  background: var(--color-paper-2);
}

.bb-traits p { margin-top: var(--space-xs) !important; }

.bb-headlines {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-sm);
  margin: 0;
  padding: 0;
  list-style: none;
}

.bb-headlines li {
  padding: var(--space-xs) var(--space-md);
  border: 1.5px solid var(--color-ink);
  border-radius: 12px;
  background: var(--color-paper-2);
  font-size: var(--text-lg);
  font-weight: 700;
  letter-spacing: -0.02em;
}

.bb-headlines li:nth-child(odd) { rotate: -1deg; }
.bb-headlines li:nth-child(even) { rotate: 1deg; }
.bb-headlines li:nth-child(3n) { background: var(--color-accent); }

.bb-pairs {
  display: grid;
  gap: var(--space-sm);
  margin: 0;
  padding: 0;
  list-style: none;
}

.bb-pair {
  display: grid;
  gap: var(--space-2xs);
  padding: var(--space-md);
  border: 1px solid var(--color-rule-2);
  border-radius: var(--radius-card);
  background: var(--color-paper-2);
}

@media (min-width: 840px) {
  .bb-pair { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr); column-gap: var(--space-lg); align-items: baseline; }
}

.bb-pair__do { font-weight: 700; }
.bb-pair__dont { color: var(--color-ink-2); }
.bb-pair__why { font-size: var(--text-sm); color: var(--color-ink-2); }

.bb-verdict {
  display: inline-block;
  margin-right: 6px;
  padding: 1px 8px;
  border: 1.5px solid var(--color-ink);
  border-radius: var(--radius-logo);
  font-size: var(--text-xs);
  font-weight: 700;
  text-decoration: none;
}

.bb-verdict--do { background: var(--color-focus); color: var(--kd-white); border-color: var(--color-focus); }
.bb-verdict--dont { background: var(--color-error); color: var(--kd-white); border-color: var(--color-error); }

/* Color usage */
.bb-usage {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
  gap: var(--space-md);
  margin: 0 0 var(--space-lg);
  padding: 0;
  list-style: none;
}

.bb-usage__item {
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--color-ink) 34%, transparent);
  border-radius: var(--radius-card);
  background: var(--color-paper-2);
}

.bb-usage__item.is-dont { border-style: dashed; }

.bb-usage__sample {
  display: grid;
  gap: 4px;
  padding: var(--space-lg) var(--space-md);
  border-bottom: 1px solid var(--color-rule-2);
}

.bb-usage__big { font-size: var(--text-xl); font-weight: 700; letter-spacing: -0.02em; }
.bb-usage__small { font-size: 0.75rem; }

.bb-usage__meta { display: grid; gap: 4px; padding: var(--space-md); }
.bb-usage__note { font-size: var(--text-sm); line-height: 1.4; }

/* Footer */
.bb-foot {
  border-top: 1px solid var(--color-rule-2);
  padding-block: var(--space-lg) calc(var(--space-lg) + env(safe-area-inset-bottom));
}

.bb-foot__bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--space-sm);
  font-size: var(--text-sm);
  color: var(--color-ink-2);
}

.bb-foot__links { display: inline-flex; flex-wrap: wrap; gap: var(--space-md); }

@media (prefers-reduced-motion: reduce) {
  .bb-header__tag,
  .bb-eyebrow__stamp,
  .bb-intro__cup,
  .bb-chip.is-on,
  .bb-count-stamp,
  .bb-num-stamp,
  .bb-step,
  .bb-headlines li { rotate: 0deg; }
}
</style>
