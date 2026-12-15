<template>
  <form class="loyalty-admin-form" novalidate @submit.prevent="onSubmit">
    <aside class="loyalty-admin-form__preview" aria-label="Card preview">
      <LoyaltyCardPreview v-model:flipped="flipped" :card="previewView" />
      <p class="admin-meta loyalty-admin-form__hint">Preview shows a few sample stamps.</p>
    </aside>

    <div class="loyalty-admin-form__main">
      <section v-if="locked" class="admin-panel loyalty-admin-form__lock" aria-labelledby="loyalty-admin-lock">
        <h2 id="loyalty-admin-lock">
          <Lock :size="15" :stroke-width="2.25" aria-hidden="true" />
          {{ force ? 'Locked rules are open' : 'Some rules are locked' }}
        </h2>
        <p class="admin-meta">{{ lockedReason }}</p>
        <label class="admin-field loyalty-admin-form__check">
          <input v-model="force" type="checkbox" aria-describedby="loyalty-admin-force-warning" />
          Force edit locked rules
        </label>
        <p
          v-if="force"
          id="loyalty-admin-force-warning"
          class="loyalty-admin-form__warn"
          role="status"
        >
          {{ forceWarning }}
        </p>
      </section>

      <!-- Design -->
      <section class="admin-panel loyalty-admin-form__panel" aria-labelledby="loyalty-admin-design">
        <h2 id="loyalty-admin-design">Design</h2>

        <div class="admin-field">
          <span id="loyalty-admin-art-label">Card image</span>
          <span class="admin-meta">JPG, PNG, or WebP under 4 MB. The card is credit-card shaped (1.586 : 1), so the middle of the image shows.</span>
          <input
            ref="fileInput"
            class="sr-only"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-labelledby="loyalty-admin-art-label"
            @change="onFile"
          />
          <div v-if="artSrc && artSize" class="loyalty-admin-form__crop">
            <div
              class="loyalty-admin-form__crop-frame"
              :style="{ aspectRatio: `${artSize.width} / ${artSize.height}`, maxWidth: `${Math.round(180 * artSize.width / artSize.height)}px` }"
            >
              <img :src="artSrc" alt="Card image with the visible area outlined" />
              <span
                class="loyalty-admin-form__crop-box"
                aria-hidden="true"
                :style="{ left: `${crop.left}%`, top: `${crop.top}%`, width: `${crop.width}%`, height: `${crop.height}%` }"
              />
            </div>
          </div>
          <div class="admin-row-actions">
            <button type="button" class="admin-btn admin-btn--ghost" @click="fileInput?.click()">
              {{ artSrc ? 'Change image' : 'Choose image' }}
            </button>
            <button v-if="artSrc" type="button" class="admin-btn admin-btn--quiet" @click="clearImage">
              Remove image
            </button>
          </div>
          <span v-if="file" class="admin-meta">{{ file.name }}</span>
          <p v-if="fileError" class="admin-error" role="alert">{{ fileError }}</p>
        </div>

        <div class="loyalty-admin-form__pair">
          <div class="admin-field">
            <span id="loyalty-admin-text-label">Text color</span>
            <div class="loyalty-admin-form__color">
              <input
                :value="textSwatch"
                type="color"
                aria-labelledby="loyalty-admin-text-label"
                @input="onColor('textHex', $event)"
              />
              <input
                v-model="draft.textHex"
                class="loyalty-admin-form__hex"
                maxlength="7"
                spellcheck="false"
                autocomplete="off"
                aria-label="Text color hex"
                :aria-invalid="showErrors && errors.textHex ? 'true' : undefined"
                @change="draft.textHex = formatHex(draft.textHex)"
              />
            </div>
            <p v-if="showErrors && errors.textHex" class="admin-error">{{ errors.textHex }}</p>
          </div>
          <div class="admin-field">
            <span id="loyalty-admin-accent-label">Stamp color</span>
            <div class="loyalty-admin-form__color">
              <input
                :value="accentSwatch"
                type="color"
                aria-labelledby="loyalty-admin-accent-label"
                @input="onColor('accentHex', $event)"
              />
              <input
                v-model="draft.accentHex"
                class="loyalty-admin-form__hex"
                maxlength="7"
                spellcheck="false"
                autocomplete="off"
                aria-label="Stamp color hex"
                :aria-invalid="showErrors && errors.accentHex ? 'true' : undefined"
                @change="draft.accentHex = formatHex(draft.accentHex)"
              />
            </div>
            <p v-if="showErrors && errors.accentHex" class="admin-error">{{ errors.accentHex }}</p>
          </div>
        </div>

        <label class="admin-field loyalty-admin-form__check">
          <input v-model="draft.scrim" type="checkbox" :disabled="!artSrc" />
          Darken the image behind the text
        </label>
        <p v-if="contrastWarning" class="loyalty-admin-form__warn" role="status">{{ contrastWarning }}</p>
      </section>

      <!-- Details -->
      <section class="admin-panel loyalty-admin-form__panel" aria-labelledby="loyalty-admin-details">
        <h2 id="loyalty-admin-details">Details</h2>
        <label class="admin-field">
          Card name
          <input
            v-model="draft.name"
            type="text"
            :maxlength="LOYALTY_NAME_MAX"
            placeholder="Kape Card"
            autocomplete="off"
            required
            :aria-invalid="showErrors && errors.name ? 'true' : undefined"
          />
        </label>
        <p v-if="showErrors && errors.name" class="admin-error">{{ errors.name }}</p>

        <label class="admin-field">
          Event (optional)
          <input v-model="draft.eventLabel" type="text" :maxlength="LOYALTY_EVENT_MAX" autocomplete="off" placeholder="Christmas 2026" />
        </label>
        <p v-if="showErrors && errors.eventLabel" class="admin-error">{{ errors.eventLabel }}</p>

        <label class="admin-field">
          Terms (optional)
          <textarea v-model="draft.terms" rows="3" :maxlength="LOYALTY_TERMS_MAX" placeholder="One stamp per drink." />
          <span class="admin-meta">{{ draft.terms.trim().length }} / {{ LOYALTY_TERMS_MAX }}</span>
        </label>
        <p v-if="showErrors && errors.terms" class="admin-error">{{ errors.terms }}</p>

        <div class="loyalty-admin-form__pair">
          <label class="admin-field">
            Starts
            <input
              v-model="startLocal"
              type="datetime-local"
              required
              :readonly="isLocked('startsAt')"
              :aria-readonly="isLocked('startsAt') ? 'true' : undefined"
            />
          </label>
          <label class="admin-field">
            Ends
            <input v-model="endLocal" type="datetime-local" required :min="isLocked('startsAt') ? originalEndLocal : undefined" />
          </label>
        </div>
        <p v-if="isLocked('startsAt')" class="admin-meta">The start is locked. The end can only move later.</p>
        <p v-if="showErrors && windowError" class="admin-error" role="alert">{{ windowError }}</p>
      </section>

      <!-- Rules -->
      <section class="admin-panel loyalty-admin-form__panel" aria-labelledby="loyalty-admin-rules">
        <h2 id="loyalty-admin-rules">Rules</h2>
        <div class="loyalty-admin-form__pair">
          <label class="admin-field">
            Stamps to fill the card
            <input
              v-model.lazy.number="draft.totalStamps"
              type="number"
              inputmode="numeric"
              :min="LOYALTY_STAMPS_MIN"
              :max="LOYALTY_STAMPS_MAX"
              step="1"
              :readonly="isLocked('totalStamps')"
              :aria-readonly="isLocked('totalStamps') ? 'true' : undefined"
              :aria-invalid="showErrors && errors.totalStamps ? 'true' : undefined"
            />
          </label>
          <label class="admin-field">
            Most stamps per visit
            <input
              v-model.number="draft.maxStampsPerVisit"
              type="number"
              inputmode="numeric"
              :min="LOYALTY_PER_VISIT_MIN"
              :max="LOYALTY_PER_VISIT_MAX"
              step="1"
              :aria-invalid="showErrors && errors.maxStampsPerVisit ? 'true' : undefined"
            />
          </label>
        </div>
        <p v-if="showErrors && errors.totalStamps" class="admin-error">{{ errors.totalStamps }}</p>
        <p v-if="showErrors && errors.maxStampsPerVisit" class="admin-error">{{ errors.maxStampsPerVisit }}</p>

        <fieldset class="admin-field loyalty-admin-form__fieldset" :disabled="isLocked('rewardMode')">
          <legend>Rewards unlock</legend>
          <div class="admin-toolbar">
            <label class="admin-chip" :class="{ 'is-active': draft.rewardMode === 'milestones' }">
              <input v-model="draft.rewardMode" class="sr-only" type="radio" value="milestones" />
              Along the way
            </label>
            <label class="admin-chip" :class="{ 'is-active': draft.rewardMode === 'completion' }">
              <input v-model="draft.rewardMode" class="sr-only" type="radio" value="completion" />
              When the card is full
            </label>
          </div>
        </fieldset>

        <label class="admin-field">
          Days to use a reward after the card ends
          <input
            v-model.number="draft.voucherGraceDays"
            type="number"
            inputmode="numeric"
            min="0"
            :max="LOYALTY_GRACE_MAX"
            step="1"
            :aria-invalid="showErrors && errors.voucherGraceDays ? 'true' : undefined"
          />
        </label>
        <p v-if="showErrors && errors.voucherGraceDays" class="admin-error">{{ errors.voucherGraceDays }}</p>

        <label class="admin-field loyalty-admin-form__check">
          <input v-model="draft.repeatable" type="checkbox" />
          Start a new card when one is finished
        </label>
      </section>

      <!-- Rewards -->
      <section class="admin-panel loyalty-admin-form__panel" aria-labelledby="loyalty-admin-rewards">
        <h2 id="loyalty-admin-rewards">Rewards</h2>
        <p v-if="isLocked('rewardStamps')" class="admin-meta">Reward stamps are locked. The wording can still change.</p>
        <ul class="loyalty-admin-form__rewards">
          <li v-for="(reward, index) in draft.rewards" :key="index" class="loyalty-admin-form__reward">
            <div class="loyalty-admin-form__reward-head">
              <label v-if="draft.rewardMode === 'milestones'" class="admin-field loyalty-admin-form__stamp">
                On stamp
                <select :value="reward.atStamp" :disabled="isLocked('rewardStamps')" @change="onRewardStamp(index, $event)">
                  <option
                    v-for="stampNo in stampNumbers"
                    :key="stampNo"
                    :value="stampNo"
                    :disabled="stampNo !== reward.atStamp && takenStamps.has(stampNo)"
                  >
                    {{ stampNo }}
                  </option>
                </select>
              </label>
              <p v-else class="admin-meta">On the last stamp ({{ draft.totalStamps }})</p>
              <button
                v-if="draft.rewardMode === 'milestones' && draft.rewards.length > 1 && !isLocked('rewardStamps')"
                type="button"
                class="admin-btn admin-btn--quiet"
                :aria-label="`Remove reward on stamp ${reward.atStamp}`"
                @click="removeReward(index)"
              >
                Remove
              </button>
            </div>
            <label class="admin-field">
              Reward
              <input v-model="reward.title" type="text" :maxlength="LOYALTY_REWARD_TITLE_MAX" placeholder="Free iced latte" autocomplete="off" />
            </label>
            <label class="admin-field">
              Details (optional)
              <input v-model="reward.details" type="text" :maxlength="LOYALTY_REWARD_DETAILS_MAX" placeholder="Any size. Add-ons not included." autocomplete="off" />
            </label>
          </li>
        </ul>
        <button
          v-if="draft.rewardMode === 'milestones' && !isLocked('rewardStamps')"
          type="button"
          class="admin-btn admin-btn--ghost loyalty-admin-form__add"
          :disabled="openStamps.length === 0"
          @click="addReward"
        >
          Add a reward
        </button>
        <p v-if="showErrors && errors.rewards" class="admin-error" role="alert">{{ errors.rewards }}</p>
      </section>

      <!-- Cafes -->
      <section class="admin-panel loyalty-admin-form__panel" aria-labelledby="loyalty-admin-cafes">
        <h2 id="loyalty-admin-cafes">Cafes</h2>
        <div class="admin-field">
          <span id="loyalty-admin-cafes-label">Customers collect stamps at</span>
          <AdminMultiSearchPicker
            v-model="shopIds"
            :options="cafeOptions"
            :status="pickerStatus"
            title="Choose cafes"
            placeholder="Choose cafes"
            search-placeholder="Search cafe name or address"
            empty-copy="No approved cafes yet."
            no-match-copy="No cafes match that search."
            loading-copy="Loading cafes…"
            error-copy="Could not load cafes."
            item-label="cafe"
            required
            :invalid="showErrors && Boolean(cafeError)"
            described-by="loyalty-admin-cafes-label"
          />
        </div>
        <p v-if="shopIds.length > 1" class="admin-meta">
          One shared card: stamps from any of these cafes count, and rewards redeem at any of them.
        </p>
        <p v-if="lockedShopIds.length && !force" class="admin-meta">
          Customers already joined, so cafes can be added but not removed.
        </p>
        <p v-if="showErrors && cafeError" class="admin-error" role="alert">{{ cafeError }}</p>
      </section>

      <!-- Visibility -->
      <section class="admin-panel loyalty-admin-form__panel" aria-labelledby="loyalty-admin-visibility">
        <h2 id="loyalty-admin-visibility">Visibility</h2>
        <label class="admin-field loyalty-admin-form__check">
          <input v-model="enabled" type="checkbox" />
          Card is on
        </label>
        <p class="admin-meta">{{ enabledCopy }}</p>
      </section>

      <p v-if="showErrors && firstError" class="admin-error" role="alert">{{ firstError }}</p>
      <p v-if="formError" class="admin-error" role="alert">{{ formError }}</p>

      <div class="admin-row-actions loyalty-admin-form__actions">
        <button class="admin-btn" type="submit" :disabled="saving" :aria-busy="saving || undefined">
          <AdminBusyLabel :busy="saving">{{ saving ? 'Saving…' : submitLabel }}</AdminBusyLabel>
        </button>
      </div>
    </div>
  </form>
</template>

<script lang="ts" setup>
import { Lock } from 'lucide-vue-next'
import AdminBusyLabel from '~/components/admin/AdminBusyLabel.vue'
import AdminMultiSearchPicker from '~/components/admin/AdminMultiSearchPicker.vue'
import LoyaltyCardPreview from '~/components/loyalty/LoyaltyCardPreview.vue'
import type { AdminLoyaltyCard } from '~/types/admin'
import type { LoyaltyCardDraft, LoyaltyLockedField } from '~/types/loyalty'
import { adminForceWarning, adminLoyaltyDraft, type AdminLoyaltyFormSubmit } from '~/utils/admin-loyalty'
import { fromLocalInput, formatAdminDate, toLocalInput } from '~/utils/admin-nav'
import type { AdminPickerOption } from '~/utils/admin-picker'
import { formatCafeThemeHex, parseCafeThemeHex } from '~/utils/cafe-theme'
import {
  LOYALTY_EVENT_MAX,
  LOYALTY_GRACE_MAX,
  LOYALTY_NAME_MAX,
  LOYALTY_PER_VISIT_MAX,
  LOYALTY_PER_VISIT_MIN,
  LOYALTY_REWARD_DETAILS_MAX,
  LOYALTY_REWARD_TITLE_MAX,
  LOYALTY_STAMPS_MAX,
  LOYALTY_STAMPS_MIN,
  LOYALTY_TERMS_MAX,
  lockedFields,
  loyaltyCafeError,
  loyaltyCardErrors,
  loyaltyContrastWarning,
  loyaltyFileError,
  loyaltyLockedReason,
} from '~/utils/loyalty-cards'
import { loyaltyCoverCrop, loyaltyFaceBackdropHex, loyaltyViewFromDraft, rgbToHex } from '~/utils/loyalty-face'
import { loyaltyEndsEarlierError, newLoyaltyDraft, openRewardStamps, syncLoyaltyRewards } from '~/utils/owner-loyalty'
import { publicObjectUrl } from '~/utils/shop-mapper'

const props = withDefaults(defineProps<{
  /** Card being edited; omit for a new card. */
  card?: AdminLoyaltyCard | null
  /** True once any customer joined (server lock rule). */
  locked?: boolean
  /** Distinct customers holding the card, for the force warning. */
  customers?: number
  /** Approved cafes plus any cafe already on the card. */
  cafeOptions: AdminPickerOption[]
  pickerStatus?: 'idle' | 'loading' | 'ready' | 'error'
  saving?: boolean
  submitLabel?: string
  formError?: string
}>(), {
  card: null,
  locked: false,
  customers: 0,
  pickerStatus: 'ready',
  saving: false,
  submitLabel: 'Save stamp card',
  formError: '',
})

const emit = defineEmits<{
  submit: [payload: AdminLoyaltyFormSubmit]
  invalid: [message: string]
}>()

const config = useRuntimeConfig()
const publicBase = String(config.public.r2PublicBaseUrl || '')

const flipped = ref(false)
const showErrors = ref(false)
const force = ref(false)
const enabled = ref(props.card ? props.card.enabled && !props.card.cancelled_at : true)

const lockedSet = computed(() => new Set<LoyaltyLockedField>(lockedFields(props.locked && !force.value)))
const isLocked = (field: LoyaltyLockedField) => lockedSet.value.has(field)
const lockedReason = loyaltyLockedReason()
const forceWarning = computed(() => adminForceWarning(props.customers))

const draft = reactive<LoyaltyCardDraft>(props.card ? adminLoyaltyDraft(props.card) : newLoyaltyDraft())
const originalEndsAt = props.card?.ends_at ?? null
const originalEndLocal = originalEndsAt ? toLocalInput(new Date(originalEndsAt)) : undefined

const enabledCopy = computed(() => {
  if (props.card?.cancelled_at && enabled.value) {
    return `Ended ${formatAdminDate(props.card.cancelled_at)}. Saving with the card on reopens it for its date window.`
  }
  if (props.card?.cancelled_at) return `Ended ${formatAdminDate(props.card.cancelled_at)}. Customers keep rewards already unlocked until they expire.`
  return enabled.value
    ? 'Customers can add it and cafes can stamp it during its dates.'
    : 'Off: hidden from cafe pages and the counter cannot stamp it. Wallets keep their progress.'
})

// --- Dates ---
const safeLocal = (iso: string) => {
  const date = new Date(iso)
  return Number.isFinite(date.getTime()) ? toLocalInput(date) : ''
}
const safeIso = (local: string) => {
  if (!local) return ''
  const date = new Date(local)
  return Number.isFinite(date.getTime()) ? fromLocalInput(local) : ''
}
const startLocal = ref(safeLocal(draft.startsAt))
const endLocal = ref(safeLocal(draft.endsAt))
watch(startLocal, (value) => {
  if (isLocked('startsAt')) return
  draft.startsAt = safeIso(value)
})
watch(endLocal, (value) => {
  draft.endsAt = safeIso(value)
})
// Turning force off puts locked fields back to what the card has.
watch(force, (on) => {
  if (on || !props.card || !props.locked) return
  const saved = adminLoyaltyDraft(props.card)
  draft.totalStamps = saved.totalStamps
  draft.rewardMode = saved.rewardMode
  draft.startsAt = saved.startsAt
  startLocal.value = safeLocal(saved.startsAt)
  const titles = new Map(draft.rewards.map((reward) => [reward.atStamp, reward]))
  draft.rewards = saved.rewards.map((reward) => {
    const edited = titles.get(reward.atStamp)
    return edited ? { ...reward, title: edited.title, details: edited.details } : reward
  })
  for (const id of lockedShopIds.value) {
    if (!shopIds.value.includes(id)) shopIds.value = [...shopIds.value, id]
  }
})

// --- Rewards ---
watch(() => [draft.totalStamps, draft.rewardMode] as const, ([total, mode]) => {
  if (isLocked('rewardStamps')) return
  if (!Number.isInteger(total) || total < LOYALTY_STAMPS_MIN || total > LOYALTY_STAMPS_MAX) return
  draft.rewards = syncLoyaltyRewards(draft.rewards, total, mode)
})

const stampNumbers = computed(() => {
  const total = Number.isInteger(draft.totalStamps) ? Math.min(LOYALTY_STAMPS_MAX, Math.max(0, draft.totalStamps)) : 0
  return Array.from({ length: total }, (_, index) => index + 1)
})
const takenStamps = computed(() => new Set(draft.rewards.map((reward) => reward.atStamp)))
const openStamps = computed(() => openRewardStamps(draft.rewards, draft.totalStamps))

const addReward = () => {
  const half = Math.ceil(draft.totalStamps / 2)
  const next = openStamps.value.find((stampNo) => stampNo >= half) ?? openStamps.value[0]
  if (!next) return
  draft.rewards = [...draft.rewards, { atStamp: next, title: '', details: '' }].sort((a, b) => a.atStamp - b.atStamp)
}

const removeReward = (index: number) => {
  if (draft.rewards.length <= 1) return
  draft.rewards = draft.rewards.filter((_, i) => i !== index)
}

const onRewardStamp = (index: number, event: Event) => {
  const value = Number((event.target as HTMLSelectElement).value)
  const reward = draft.rewards[index]
  if (!reward || !Number.isInteger(value)) return
  reward.atStamp = value
  draft.rewards = [...draft.rewards].sort((a, b) => a.atStamp - b.atStamp)
}

// --- Colors ---
const formatHex = (value: string) => formatCafeThemeHex(value) || value.trim()
const textSwatch = computed(() => parseCafeThemeHex(draft.textHex) ?? '#FFFFFF')
const accentSwatch = computed(() => parseCafeThemeHex(draft.accentHex) ?? '#D9793B')
const onColor = (field: 'textHex' | 'accentHex', event: Event) => {
  draft[field] = ((event.target as HTMLInputElement).value || '').toUpperCase()
}

// --- Image ---
const fileInput = ref<HTMLInputElement | null>(null)
const file = ref<File | null>(null)
const blobSrc = ref('')
const fileError = ref('')
const artSize = ref<{ width: number; height: number } | null>(null)
const artAverage = ref<string | null>(null)

const artSrc = computed(() => blobSrc.value || publicObjectUrl(draft.backgroundKey, publicBase) || '')
const crop = computed(() => (artSize.value ? loyaltyCoverCrop(artSize.value.width, artSize.value.height) : loyaltyCoverCrop(0, 0)))

const revokeBlob = () => {
  if (blobSrc.value) URL.revokeObjectURL(blobSrc.value)
  blobSrc.value = ''
}

const onFile = (event: Event) => {
  const input = event.target as HTMLInputElement
  const next = input.files?.[0] ?? null
  const issue = loyaltyFileError(next)
  if (issue) {
    input.value = ''
    fileError.value = issue
    emit('invalid', issue)
    return
  }
  fileError.value = ''
  file.value = next
  revokeBlob()
  if (next) {
    blobSrc.value = URL.createObjectURL(next)
    draft.scrim = true
  }
}

const clearImage = () => {
  file.value = null
  revokeBlob()
  draft.backgroundKey = null
  if (fileInput.value) fileInput.value.value = ''
  fileError.value = ''
}

let measureSeq = 0
/** Natural size (crop guide) and average color (contrast warning). Cross-origin art may not be readable. */
const measureArt = (src: string) => {
  const seq = ++measureSeq
  artSize.value = null
  artAverage.value = null
  if (!src || !import.meta.client) return
  const image = new Image()
  if (!src.startsWith('blob:')) image.crossOrigin = 'anonymous'
  image.decoding = 'async'
  image.onload = () => {
    if (seq !== measureSeq) return
    artSize.value = { width: image.naturalWidth, height: image.naturalHeight }
    try {
      const canvas = document.createElement('canvas')
      canvas.width = 16
      canvas.height = 10
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.drawImage(image, 0, 0, 16, 10)
      const data = ctx.getImageData(0, 0, 16, 10).data
      let r = 0
      let g = 0
      let b = 0
      const count = data.length / 4
      for (let i = 0; i < data.length; i += 4) {
        r += data[i] ?? 0
        g += data[i + 1] ?? 0
        b += data[i + 2] ?? 0
      }
      artAverage.value = rgbToHex(r / count, g / count, b / count)
    } catch {
      artAverage.value = null
    }
  }
  image.onerror = () => {
    if (seq !== measureSeq) return
    artSize.value = null
  }
  image.src = src
}
watch(artSrc, (src) => measureArt(src), { immediate: true })

const contrastWarning = computed(() => {
  const backdrop = loyaltyFaceBackdropHex({
    textHex: draft.textHex,
    hasImage: Boolean(artSrc.value),
    imageHex: artAverage.value,
    scrim: draft.scrim,
  })
  if (backdrop) return loyaltyContrastWarning(draft.textHex, backdrop)
  if (artSrc.value && !draft.scrim) return 'Check the preview: if the text is hard to read on the image, turn on the dark scrim.'
  return null
})

// --- Cafes ---
const shopIds = ref<string[]>([...(props.card?.shop_ids ?? [])])
const lockedShopIds = computed(() => (props.locked ? props.card?.shop_ids ?? [] : []))
const cafeName = (id: string) => props.cafeOptions.find((option) => option.id === id)?.title ?? ''
const selectedNames = computed(() => shopIds.value.map(cafeName).filter(Boolean))

const cafeError = computed(() => {
  const missing = loyaltyCafeError(shopIds.value)
  if (missing) return missing
  if (!force.value) {
    const kept = new Set(shopIds.value)
    if (lockedShopIds.value.some((id) => !kept.has(id))) {
      return 'Customers already joined, so cafes can be added but not removed. Force edit to remove one.'
    }
  }
  return null
})

// --- Validation ---
const errors = computed(() => loyaltyCardErrors(draft))
const windowError = computed(() => (
  errors.value.window ?? loyaltyEndsEarlierError(originalEndsAt, draft.endsAt, props.locked && !force.value)
))
const orderedErrors = computed(() => [
  fileError.value || null,
  errors.value.textHex,
  errors.value.accentHex,
  errors.value.name,
  errors.value.eventLabel,
  errors.value.terms,
  windowError.value,
  errors.value.totalStamps,
  errors.value.maxStampsPerVisit,
  errors.value.voucherGraceDays,
  errors.value.rewards,
  cafeError.value,
])
const firstError = computed(() => orderedErrors.value.find(Boolean) ?? null)

const onSubmit = () => {
  showErrors.value = true
  if (firstError.value) {
    emit('invalid', firstError.value)
    return
  }
  emit('submit', {
    draft: {
      ...draft,
      textHex: formatHex(draft.textHex),
      accentHex: formatHex(draft.accentHex),
      rewards: draft.rewards.map((reward) => ({ ...reward })),
    },
    shopIds: [...shopIds.value],
    enabled: enabled.value,
    force: props.locked && force.value,
    backgroundFile: file.value,
  })
}

// --- Preview ---
const previewView = computed(() => loyaltyViewFromDraft(draft, {
  backgroundSrc: artSrc.value || null,
  cafeNames: selectedNames.value,
}))

/** After a save the parent clears the picked file (it is uploaded now) and drops force. */
const markSaved = (backgroundKey: string | null) => {
  file.value = null
  revokeBlob()
  draft.backgroundKey = backgroundKey
  if (fileInput.value) fileInput.value.value = ''
  showErrors.value = false
  force.value = false
}

defineExpose({ markSaved })

onBeforeUnmount(() => {
  revokeBlob()
})
</script>

<style scoped>
.loyalty-admin-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas:
    'preview'
    'main';
  gap: 16px;
  width: 100%;
}

.loyalty-admin-form__preview {
  grid-area: preview;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  max-width: 400px;
  justify-self: center;
}

.loyalty-admin-form__hint {
  text-align: center;
}

.loyalty-admin-form .admin-field .admin-meta {
  margin: 0;
  font-weight: 400;
}

.loyalty-admin-form__main {
  grid-area: main;
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

@media (min-width: 1100px) {
  .loyalty-admin-form {
    grid-template-columns: minmax(0, 1fr) minmax(300px, 380px);
    grid-template-areas: 'main preview';
    align-items: start;
  }

  .loyalty-admin-form__preview {
    position: sticky;
    top: 0;
  }
}

.loyalty-admin-form__panel,
.loyalty-admin-form__lock {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.loyalty-admin-form__lock {
  border-color: color-mix(in srgb, var(--kd-accent) 60%, transparent);
  background: color-mix(in srgb, var(--kd-accent) 12%, #faf8f5);
}

.loyalty-admin-form__lock h2 {
  display: flex;
  align-items: center;
  gap: 8px;
}

.loyalty-admin-form__lock .admin-meta {
  margin: 0;
}

.loyalty-admin-form__pair {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px;
}

.loyalty-admin-form__color {
  display: flex;
  align-items: center;
  gap: 8px;
}

.loyalty-admin-form__color input[type='color'] {
  flex: 0 0 auto;
  width: 44px;
  min-height: 44px;
  height: 44px;
  padding: 2px;
  cursor: pointer;
}

.loyalty-admin-form__hex {
  max-width: 9rem;
  font-variant-numeric: tabular-nums;
  text-transform: uppercase;
}

.loyalty-admin-form__check {
  min-height: 44px;
}

.loyalty-admin-form__fieldset {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.loyalty-admin-form__fieldset legend {
  margin: 0 0 8px;
  padding: 0;
}

.loyalty-admin-form__fieldset:disabled .admin-chip {
  opacity: 0.55;
  cursor: not-allowed;
}

.loyalty-admin-form__fieldset .admin-chip:focus-within {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.loyalty-admin-form__rewards {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.loyalty-admin-form__reward {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 16%, transparent);
  border-radius: 8px;
}

.loyalty-admin-form__reward-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px;
}

.loyalty-admin-form__reward-head .admin-meta {
  margin: 0;
}

.loyalty-admin-form__stamp {
  width: 8rem;
}

.loyalty-admin-form__add {
  align-self: flex-start;
}

.loyalty-admin-form__crop-frame {
  position: relative;
  width: 100%;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 8px;
  background: #f2f2f2;
}

.loyalty-admin-form__crop-frame img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: fill;
  opacity: 0.55;
}

.loyalty-admin-form__crop-box {
  position: absolute;
  box-sizing: border-box;
  border: 2px dashed var(--kd-ink);
  outline: 2px dashed #faf8f5;
  outline-offset: -4px;
}

.loyalty-admin-form__warn {
  margin: 0;
  padding: 10px 12px;
  border-left: 3px solid var(--kd-destructive);
  background: color-mix(in srgb, var(--kd-destructive) 8%, #faf8f5);
  font-size: 0.7875rem;
  font-weight: 700;
  line-height: 1.35;
}

.loyalty-admin-form__actions {
  justify-content: flex-end;
}

.loyalty-admin-form :deep(input[readonly]),
.loyalty-admin-form select:disabled {
  background: color-mix(in srgb, var(--kd-ink) 6%, #faf8f5);
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  cursor: not-allowed;
}

.loyalty-admin-form [aria-invalid='true'] {
  border-color: var(--kd-destructive);
}
</style>
