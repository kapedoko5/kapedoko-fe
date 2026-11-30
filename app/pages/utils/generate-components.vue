<template>
  <IonPage>
    <IonContent class="gen-content">
      <main class="gen">
        <header class="gen__head">
          <h1>Generate components</h1>
          <p>Build a component, copy it, then paste it into Photoshop or Canva. Exports are PNGs with a transparent background.</p>
        </header>

        <div class="gen__grid">
          <section class="gen__panel" aria-labelledby="gen-controls">
            <h2 id="gen-controls" class="gen__h2">Settings</h2>

            <div class="gen__field">
              <label class="gen__label" for="gen-kind">Component</label>
              <select id="gen-kind" v-model="kind" class="gen__input">
                <option v-for="item in kinds" :key="item.id" :value="item.id">{{ item.label }}</option>
              </select>
            </div>

            <!-- Vibe tag / badge / bag -->
            <template v-if="isSingle">
              <div v-if="kind !== 'bag' && presets.length" class="gen__field">
                <label class="gen__label" for="gen-preset">Start from an existing {{ kind === 'vibe' ? 'vibe' : 'badge' }}</label>
                <select id="gen-preset" class="gen__input" @change="onPreset(($event.target as HTMLSelectElement).value)">
                  <option value="">Custom</option>
                  <option v-for="p in presets" :key="p.id" :value="p.id">{{ p.label }}</option>
                </select>
              </div>

              <div class="gen__field">
                <label class="gen__label" for="gen-label">{{ kind === 'bag' ? 'Cafe name' : 'Label' }}</label>
                <input id="gen-label" v-model="label" class="gen__input" type="text" maxlength="40">
              </div>

              <template v-if="kind === 'bag'">
                <div class="gen__field">
                  <label class="gen__label" for="gen-origin">Origin line</label>
                  <input id="gen-origin" v-model="origin" class="gen__input" type="text" maxlength="60">
                </div>
                <div class="gen__field">
                  <label class="gen__label" for="gen-hours">Hours</label>
                  <input id="gen-hours" v-model="hours" class="gen__input" type="text" maxlength="30">
                </div>
                <div class="gen__field gen__field--two">
                  <div>
                    <label class="gen__label" for="gen-wifi">WiFi</label>
                    <select id="gen-wifi" v-model="wifi" class="gen__input">
                      <option v-for="o in amenityOptions" :key="o.id" :value="o.value">{{ o.label }}</option>
                    </select>
                  </div>
                  <div>
                    <label class="gen__label" for="gen-plug">Outlets</label>
                    <select id="gen-plug" v-model="plug" class="gen__input">
                      <option v-for="o in amenityOptions" :key="o.id" :value="o.value">{{ o.label }}</option>
                    </select>
                  </div>
                </div>
                <div class="gen__field">
                  <label class="gen__label" for="gen-bagvibe">Vibe chip text (leave empty for none)</label>
                  <input id="gen-bagvibe" v-model="bagVibe" class="gen__input" type="text" maxlength="40">
                </div>
              </template>

              <div class="gen__field">
                <label class="gen__label" for="gen-color">{{ kind === 'bag' ? 'Vibe chip color' : 'Color' }}</label>
                <div class="gen__color">
                  <input id="gen-color" v-model="color" class="gen__swatch" type="color">
                  <input v-model="color" class="gen__input" type="text" maxlength="7" aria-label="Color hex code" spellcheck="false">
                </div>
              </div>

              <div class="gen__field">
                <span id="gen-icon-label" class="gen__label">{{ kind === 'bag' ? 'Vibe chip icon' : 'Icon' }}</span>
                <div class="gen__icons" role="radiogroup" aria-labelledby="gen-icon-label">
                  <button
                    v-for="item in icons"
                    :key="item.id"
                    type="button"
                    role="radio"
                    class="gen__icon"
                    :class="{ 'is-on': iconId === item.id }"
                    :aria-checked="iconId === item.id"
                    :aria-label="item.label"
                    :title="item.label"
                    @click="iconId = item.id"
                  >
                    <component :is="item.icon" :size="18" :stroke-width="2.25" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </template>

            <!-- Amenity stamp -->
            <template v-if="kind === 'stamp'">
              <div class="gen__field">
                <label class="gen__label" for="gen-noun">Amenity</label>
                <select id="gen-noun" v-model="stampNoun" class="gen__input">
                  <option v-for="s in stampPresets" :key="s.noun" :value="s.noun">{{ s.noun }}</option>
                </select>
              </div>
              <div class="gen__field">
                <label class="gen__label" for="gen-word">Stamp text</label>
                <input id="gen-word" v-model="stampWord" class="gen__input" type="text" maxlength="20">
              </div>
              <div class="gen__field">
                <label class="gen__label" for="gen-state">Style</label>
                <select id="gen-state" v-model="stampState" class="gen__input">
                  <option value="yes">Confirmed (orange tint)</option>
                  <option value="soft">Unknown (dashed)</option>
                  <option value="no">Not available (red tint)</option>
                </select>
              </div>
              <div class="gen__field">
                <label class="gen__label" for="gen-stamptilt">Tilt: {{ stampTilt }}°</label>
                <input id="gen-stamptilt" v-model.number="stampTilt" type="range" min="-6" max="6" step="0.2">
              </div>
            </template>

            <!-- Filter chips -->
            <fieldset v-if="kind === 'chips'" class="gen__fieldset">
              <legend class="gen__label">Filters</legend>
              <div v-for="f in chipOptions" :key="f.id" class="gen__chiprow">
                <label class="gen__check">
                  <input v-model="chipShown[f.id]" type="checkbox">
                  {{ f.label }}
                </label>
                <label class="gen__check">
                  <input v-model="chipOn[f.id]" type="checkbox" :disabled="!chipShown[f.id]">
                  Active
                </label>
              </div>
            </fieldset>

            <!-- Vibe sticker set -->
            <template v-if="kind === 'vibeset'">
              <fieldset class="gen__fieldset">
                <legend class="gen__label">Vibes ({{ pickedVibes.length }} picked)</legend>
                <div class="gen__vibes">
                  <label v-for="v in vibeChoices" :key="v.key" class="gen__check">
                    <input v-model="vibePicks" type="checkbox" :value="v.key">
                    {{ v.label }}
                  </label>
                </div>
              </fieldset>
              <div class="gen__field">
                <label class="gen__label" for="gen-cols">Columns</label>
                <select id="gen-cols" v-model.number="columns" class="gen__input">
                  <option v-for="c in [1, 2, 3, 4]" :key="c" :value="c">{{ c }}</option>
                </select>
              </div>
            </template>

            <!-- Phone mockup -->
            <template v-if="kind === 'phone'">
              <div class="gen__field">
                <label class="gen__label" for="gen-shot">App screenshot</label>
                <input id="gen-shot" class="gen__input" type="file" accept="image/png,image/jpeg,image/webp" @change="onShot">
              </div>
              <label class="gen__check">
                <input v-model="island" type="checkbox">
                Show camera island
              </label>
            </template>

            <template v-if="kind === 'vibe' || kind === 'vibeset'">
              <label class="gen__check">
                <input v-model="selected" type="checkbox">
                Selected look (filled, with check)
              </label>
            </template>
            <div v-if="kind === 'vibe'" class="gen__field">
              <label class="gen__label" for="gen-tilt">Tilt: {{ tilt }}°</label>
              <input id="gen-tilt" v-model.number="tilt" type="range" min="-6" max="6" step="0.2">
            </div>

            <div class="gen__field gen__field--two">
              <div>
                <label class="gen__label" for="gen-scale">Export size</label>
                <select id="gen-scale" v-model.number="scale" class="gen__input">
                  <option v-for="s in scales" :key="s" :value="s">{{ s }}x</option>
                </select>
              </div>
              <div>
                <label class="gen__label" for="gen-bg">Background</label>
                <select id="gen-bg" v-model="bg" class="gen__input">
                  <option value="transparent">Transparent</option>
                  <option value="paper">Paper (#FAF8F5)</option>
                </select>
              </div>
            </div>
          </section>

          <section class="gen__panel" aria-labelledby="gen-preview">
            <h2 id="gen-preview" class="gen__h2">Preview</h2>
            <div class="gen__stage">
              <img v-if="previewUrl" :src="previewUrl" :alt="`${kindName} preview`" class="gen__preview" :class="{ 'gen__preview--tall': kind === 'phone' }">
              <p v-else class="gen__muted">Drawing…</p>
            </div>

            <div class="gen__actions">
              <button type="button" class="gen__btn gen__btn--primary" :disabled="busy || !previewUrl" @click="copy">
                <Copy :size="16" :stroke-width="2.25" aria-hidden="true" />
                Copy image
              </button>
              <button type="button" class="gen__btn" :disabled="busy || !previewUrl" @click="download">
                <Download :size="16" :stroke-width="2.25" aria-hidden="true" />
                Download PNG
              </button>
              <button v-if="kind === 'vibeset'" type="button" class="gen__btn" :disabled="busy || !pickedVibes.length" @click="downloadZip">
                <Download :size="16" :stroke-width="2.25" aria-hidden="true" />
                Each as zip
              </button>
            </div>
            <p class="gen__status" role="status" aria-live="polite">{{ status }}</p>
            <p class="gen__muted">
              Tip: if pasting does nothing in your editor, use Download and drag the file in.
              Bigger export sizes stay sharp when you scale the component up.
            </p>
          </section>
        </div>
      </main>
    </IonContent>
  </IonPage>
</template>

<script lang="ts" setup>
import { IonContent, IonPage } from '@ionic/vue'
import {
  Armchair, BatteryCharging, Copy, CreditCard, Download, Flame, Hourglass, Navigation, Plug, Unplug, Wifi, WifiOff, Zap,
} from 'lucide-vue-next'
import type { Component } from 'vue'
import { LANDING_FALLBACK_VIBES } from '~/data/landing-samples'
import type { BadgeNameRow, VibeTagNameRow } from '~/types/admin'
import { BADGE_DEFAULT_COLOR, BADGE_LUCIDE_ICONS, isBadgeColor, normalizeBadgeColor, resolveBadgeLucideId } from '~/utils/admin-badges'
import {
  VIBE_TAG_DEFAULT_COLOR, VIBE_TAG_LUCIDE_ICONS, isVibeTagColor, normalizeVibeTagColor, resolveVibeTagLucideId, vibeTagLucideComponent,
} from '~/utils/admin-vibe-tags'
import { CAFE_FILTERS, type CafeFilterIcon } from '~/utils/cafe-filters'
import {
  buildZip, canvasToBlob, exportFileName, renderComponentCanvas,
  type Background, type ComponentKind, type StampState,
} from '~/utils/component-export'

useHead({
  title: 'Generate components',
  meta: [{ name: 'robots', content: 'noindex' }],
})

const supabase = useSupabaseClient()

const kinds: { id: ComponentKind; label: string }[] = [
  { id: 'vibe', label: 'Vibe tag' },
  { id: 'badge', label: 'Cafe badge' },
  { id: 'bag', label: 'Cafe bag card' },
  { id: 'stamp', label: 'Amenity stamp' },
  { id: 'chips', label: 'Filter chips' },
  { id: 'vibeset', label: 'Vibe sticker set' },
  { id: 'phone', label: 'Phone mockup' },
]
const scales = [2, 3, 4, 6, 8]

const kind = ref<ComponentKind>('vibe')
const label = ref('Quiet corner')
const color = ref(VIBE_TAG_DEFAULT_COLOR)
const iconId = ref<string>('coffee')
const selected = ref(true)
const tilt = ref(-1.6)
const scale = ref(4)
const bg = ref<Background>('transparent')

// Bag card
const origin = ref('Sample · Quezon City')
const hours = ref('7am – 10pm')
const wifi = ref<boolean | null>(true)
const plug = ref<boolean | null>(true)
const bagVibe = ref('Quiet corner')
const amenityOptions = [
  { id: 'y', label: 'Yes', value: true },
  { id: 'n', label: 'No', value: false },
  { id: 'u', label: 'Unknown', value: null },
]

// Amenity stamp
const stampPresets: { noun: string; icon: Component; offIcon?: Component; word: string }[] = [
  { noun: 'WiFi', icon: Wifi, offIcon: WifiOff, word: 'Yes' },
  { noun: 'Outlets', icon: Plug, offIcon: Unplug, word: 'Yes' },
  { noun: 'Seats', icon: Armchair, word: 'Plenty' },
  { noun: 'Pay', icon: CreditCard, word: 'Cash & card' },
]
const stampNoun = ref('WiFi')
const stampWord = ref('Yes')
const stampState = ref<StampState>('yes')
const stampTilt = ref(-1.4)
watch(stampNoun, (noun) => {
  stampWord.value = stampPresets.find((s) => s.noun === noun)?.word ?? 'Yes'
})

// Filter chips
const FILTER_ICONS: Record<CafeFilterIcon, Component> = {
  navigation: Navigation, flame: Flame, wifi: Wifi, plug: Plug, hourglass: Hourglass, zap: Zap, 'battery-charging': BatteryCharging,
}
const chipOptions = CAFE_FILTERS
const chipShown = reactive<Record<string, boolean>>(Object.fromEntries(CAFE_FILTERS.map((f) => [f.id, f.id === 'wifi' || f.id === 'plugs'])))
const chipOn = reactive<Record<string, boolean>>(Object.fromEntries(CAFE_FILTERS.map((f) => [f.id, f.id === 'wifi'])))

// Vibe set
const vibes = ref<VibeTagNameRow[]>([])
const badges = ref<BadgeNameRow[]>([])
const vibePicks = ref<string[]>([])
const columns = ref(3)
const vibeChoices = computed(() => (vibes.value.length
  ? vibes.value.map((v) => ({ key: v.id, label: v.label, color: v.color, icon: v.lucide_icon }))
  : LANDING_FALLBACK_VIBES.map((v) => ({ key: v.id, label: v.label, color: v.color, icon: v.lucideIcon }))))
const pickedVibes = computed(() => vibeChoices.value
  .filter((v) => vibePicks.value.includes(v.key))
  .map((v) => ({ label: v.label, color: normalizeVibeTagColor(v.color), icon: vibeTagLucideComponent(v.icon) })))

// Phone
const shot = shallowRef<HTMLImageElement | null>(null)
const island = ref(true)
let shotUrl = ''
const onShot = (event: Event) => {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (shotUrl) URL.revokeObjectURL(shotUrl)
  shotUrl = URL.createObjectURL(file)
  const img = new Image()
  img.onload = () => {
    shot.value = img
  }
  img.onerror = () => {
    status.value = 'Could not read that image.'
  }
  img.src = shotUrl
}

const isSingle = computed(() => kind.value === 'vibe' || kind.value === 'badge' || kind.value === 'bag')
const presets = computed(() => (kind.value === 'vibe' ? vibes.value : badges.value))
const icons = computed(() => (kind.value === 'badge' ? BADGE_LUCIDE_ICONS : VIBE_TAG_LUCIDE_ICONS))
const activeIcon = computed(() => icons.value.find((item) => item.id === iconId.value) ?? icons.value[0]!)
const kindName = computed(() => kinds.find((k) => k.id === kind.value)?.label ?? '')

const previewUrl = ref('')
const status = ref('')
const busy = ref(false)
let canvas: HTMLCanvasElement | null = null
let runId = 0

const hexColor = computed(() => (color.value.startsWith('#') ? color.value : `#${color.value}`))
const validColor = computed(() => (kind.value === 'badge' ? isBadgeColor(hexColor.value) : isVibeTagColor(hexColor.value)))
const safeColor = computed(() => (kind.value === 'badge' ? normalizeBadgeColor(hexColor.value) : normalizeVibeTagColor(hexColor.value)))

watch(kind, (next) => {
  if (next === 'vibe' || next === 'badge' || next === 'bag') {
    color.value = next === 'badge' ? BADGE_DEFAULT_COLOR : VIBE_TAG_DEFAULT_COLOR
    iconId.value = next === 'badge' ? 'gem' : 'coffee'
    label.value = { vibe: 'Quiet corner', badge: 'Top rated', bag: 'Kapihan sa Kanto' }[next]
  }
  if (next === 'vibeset' && !vibePicks.value.length) vibePicks.value = vibeChoices.value.slice(0, 6).map((v) => v.key)
})

const onPreset = (id: string) => {
  if (!id) return
  if (kind.value === 'vibe') {
    const row = vibes.value.find((item) => item.id === id)
    if (!row) return
    label.value = row.label
    color.value = normalizeVibeTagColor(row.color)
    iconId.value = resolveVibeTagLucideId(row.lucide_icon)
  } else {
    const row = badges.value.find((item) => item.id === id)
    if (!row) return
    label.value = row.label
    color.value = normalizeBadgeColor(row.color)
    iconId.value = resolveBadgeLucideId(row.lucide_icon)
  }
}

const buildOptions = () => {
  const preset = stampPresets.find((s) => s.noun === stampNoun.value) ?? stampPresets[0]!
  return {
    kind: kind.value,
    label: label.value,
    color: safeColor.value,
    icon: activeIcon.value.icon,
    scale: scale.value,
    selected: selected.value,
    tilt: tilt.value,
    bg: bg.value,
    columns: columns.value,
    bag: { origin: origin.value, hours: hours.value, wifi: wifi.value, plug: plug.value, vibeLabel: bagVibe.value },
    stamp: {
      noun: preset.noun,
      icon: stampState.value === 'no' && preset.offIcon ? preset.offIcon : preset.icon,
      word: stampWord.value.trim() || '—',
      state: stampState.value,
      tilt: stampTilt.value,
    },
    chips: chipOptions
      .filter((f) => chipShown[f.id])
      .map((f) => ({ label: f.label, icon: FILTER_ICONS[f.icon], on: !!chipOn[f.id] })),
    vibes: pickedVibes.value,
    phone: { image: shot.value, island: island.value },
  }
}

const draw = async () => {
  if (!import.meta.client) return
  const id = ++runId
  try {
    const next = await renderComponentCanvas(buildOptions())
    if (id !== runId) return
    const blob = await canvasToBlob(next)
    if (id !== runId) return
    canvas = next
    if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
    previewUrl.value = URL.createObjectURL(blob)
  } catch (error) {
    if (id === runId) status.value = error instanceof Error ? error.message : 'Could not draw this component.'
  }
}

let timer: ReturnType<typeof setTimeout> | undefined
watch(
  [kind, label, safeColor, iconId, scale, bg, selected, tilt, origin, hours, wifi, plug, bagVibe,
    stampNoun, stampWord, stampState, stampTilt, chipShown, chipOn, vibePicks, columns, vibes, shot, island],
  () => {
    clearTimeout(timer)
    timer = setTimeout(draw, 120)
  },
  { deep: true },
)

const copy = async () => {
  if (!canvas) return
  const source = canvas
  busy.value = true
  status.value = ''
  try {
    if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
      throw new Error('This browser cannot copy images. Use Download instead.')
    }
    // Pass a promise so Safari keeps the user gesture while the PNG encodes.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': canvasToBlob(source) })])
    status.value = 'Copied. Paste it into Photoshop or Canva.'
  } catch (error) {
    status.value = error instanceof Error ? error.message : 'Copy failed. Use Download instead.'
  } finally {
    busy.value = false
  }
}

const save = (href: string, name: string) => {
  const a = document.createElement('a')
  a.href = href
  a.download = name
  a.click()
}

const download = () => {
  if (!previewUrl.value) return
  const name = kind.value === 'vibeset' ? 'vibe-set' : kind.value === 'phone' ? 'phone' : kind.value === 'chips' ? 'filters' : kind.value === 'stamp' ? stampNoun.value : label.value
  save(previewUrl.value, exportFileName(kind.value, name, scale.value))
  status.value = 'Downloaded.'
}

const downloadZip = async () => {
  busy.value = true
  status.value = 'Building zip…'
  try {
    const files: { name: string; data: Uint8Array }[] = []
    for (const v of pickedVibes.value) {
      const c = await renderComponentCanvas({
        ...buildOptions(), kind: 'vibe', label: v.label, color: v.color, icon: v.icon, tilt: 0,
      })
      files.push({ name: exportFileName('vibe', v.label, scale.value), data: new Uint8Array(await (await canvasToBlob(c)).arrayBuffer()) })
    }
    const url = URL.createObjectURL(buildZip(files))
    save(url, `kapedoko-vibes@${scale.value}x.zip`)
    setTimeout(() => URL.revokeObjectURL(url), 10000)
    status.value = `Downloaded ${files.length} stickers.`
  } catch (error) {
    status.value = error instanceof Error ? error.message : 'Could not build the zip.'
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  void draw()
  const [v, b] = await Promise.all([
    supabase.from('vibe_tag_names').select('*').eq('enabled', true).order('label', { ascending: true }),
    supabase.from('badge_names').select('*').eq('enabled', true).order('label', { ascending: true }),
  ])
  vibes.value = (v.data ?? []) as VibeTagNameRow[]
  badges.value = (b.data ?? []) as BadgeNameRow[]
})

onBeforeUnmount(() => {
  clearTimeout(timer)
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  if (shotUrl) URL.revokeObjectURL(shotUrl)
})

// Surface an invalid hex without blocking: the preview falls back to the default color.
watch(validColor, (ok) => {
  status.value = ok ? '' : 'Use a 6-digit hex color like #1F6F6B. Showing the default for now.'
})
</script>

<style scoped>
.gen-content {
  --background: #f2f2f2;
}

.gen {
  max-width: 62rem;
  margin-inline: auto;
  padding: max(2rem, calc(env(safe-area-inset-top) + 16px)) 20px calc(2.5rem + env(safe-area-inset-bottom));
  color: var(--kd-ink, #1c1917);
  font-family: 'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

.gen__head h1 {
  margin: 0 0 6px;
  font-size: 1.75rem;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.gen__head p {
  margin: 0 0 24px;
  max-width: 36rem;
  line-height: 1.45;
}

.gen__grid {
  display: grid;
  gap: 16px;
  grid-template-columns: 1fr;
}

@media (min-width: 820px) {
  .gen__grid {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    align-items: start;
  }
}

.gen__panel {
  display: grid;
  gap: 16px;
  padding: 20px;
  border: 1px solid color-mix(in srgb, var(--kd-ink, #1c1917) 16%, transparent);
  border-radius: 16px;
  background: #faf8f5;
}

.gen__h2 {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
}

.gen__field {
  display: grid;
  gap: 6px;
}

.gen__field--two {
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.gen__field--two > div {
  display: grid;
  gap: 6px;
}

.gen__fieldset {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}

.gen__chiprow {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.gen__vibes {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 0 8px;
}

.gen__label {
  font-size: 0.8125rem;
  font-weight: 700;
}

.gen__input {
  width: 100%;
  min-height: 44px;
  padding: 8px 12px;
  border: 1.5px solid color-mix(in srgb, var(--kd-ink, #1c1917) 30%, transparent);
  border-radius: 10px;
  background: #fff;
  color: inherit;
  font: inherit;
}

.gen__color {
  display: grid;
  grid-template-columns: 56px 1fr;
  gap: 8px;
}

.gen__swatch {
  width: 56px;
  height: 44px;
  padding: 2px;
  border: 1.5px solid color-mix(in srgb, var(--kd-ink, #1c1917) 30%, transparent);
  border-radius: 10px;
  background: #fff;
  cursor: pointer;
}

.gen__icons {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(44px, 1fr));
  gap: 6px;
}

.gen__icon {
  display: grid;
  place-items: center;
  min-height: 44px;
  border: 1.5px solid color-mix(in srgb, var(--kd-ink, #1c1917) 22%, transparent);
  border-radius: 10px;
  background: #fff;
  color: inherit;
  cursor: pointer;
}

.gen__icon.is-on {
  border-color: var(--kd-primary, #1f6f6b);
  background: color-mix(in srgb, var(--kd-primary, #1f6f6b) 14%, #fff);
}

.gen__check {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  font-size: 0.875rem;
  font-weight: 600;
}

.gen__stage {
  display: grid;
  place-items: center;
  min-height: 220px;
  padding: 24px;
  overflow: auto;
  border-radius: 12px;
  /* Checkerboard so transparency is obvious. */
  background:
    conic-gradient(#e6e1d8 25%, #faf8f5 0 50%, #e6e1d8 0 75%, #faf8f5 0) 0 0 / 20px 20px;
}

.gen__preview {
  max-width: 100%;
  height: auto;
  width: min(100%, 420px);
  object-fit: contain;
}

.gen__preview--tall {
  width: auto;
  max-height: 560px;
}

.gen__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.gen__btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 16px;
  border: 1.5px solid var(--kd-ink, #1c1917);
  border-radius: 12px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}

.gen__btn--primary {
  border-color: var(--kd-primary, #1f6f6b);
  background: var(--kd-primary, #1f6f6b);
  color: #fff;
}

.gen__btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.gen__btn:focus-visible,
.gen__icon:focus-visible,
.gen__input:focus-visible {
  outline: 2px solid var(--kd-primary, #1f6f6b);
  outline-offset: 2px;
}

.gen__status {
  min-height: 1.25rem;
  margin: 0;
  font-size: 0.875rem;
  font-weight: 600;
}

.gen__muted {
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.4;
  color: color-mix(in srgb, var(--kd-ink, #1c1917) 72%, #faf8f5);
}
</style>
