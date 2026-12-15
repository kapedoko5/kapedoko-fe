<template>
  <form class="kd-loyalty-form" novalidate @submit.prevent="onSubmit">
    <aside class="kd-loyalty-form__preview" aria-label="Card preview">
      <LoyaltyCardPreview v-model:flipped="flipped" :card="previewView" />
      <p class="kd-loyalty-form__hint">Preview shows a few sample stamps.</p>
    </aside>

    <div class="kd-loyalty-form__main">
      <nav class="kd-loyalty-form__steps" aria-label="Stamp card steps">
        <ol>
          <li v-for="(item, index) in steps" :key="item.id">
            <button
              type="button"
              class="kd-loyalty-form__step"
              :class="{ 'is-active': step === item.id, 'has-error': showErrors && stepHasError(item.id) }"
              :aria-current="step === item.id ? 'step' : undefined"
              @click="goStep(item.id)"
            >
              <span class="kd-loyalty-form__step-num" aria-hidden="true">{{ index + 1 }}</span>
              {{ item.label }}
              <span v-if="showErrors && stepHasError(item.id)" class="kd-loyalty-sr">(needs attention)</span>
            </button>
          </li>
        </ol>
      </nav>

      <p v-if="locked" class="kd-loyalty-form__locked" role="note">
        <Lock :size="15" :stroke-width="2.25" aria-hidden="true" />
        {{ lockedReason }}
      </p>

      <!-- 1. Design -->
      <section v-show="step === 'design'" class="kd-loyalty-form__panel" aria-labelledby="kd-loyalty-step-design">
        <h2 id="kd-loyalty-step-design" ref="headingDesign" tabindex="-1">Design</h2>

        <PlanLocked
          v-if="brandingLocked"
          compact
          :feature="'Custom card branding'"
          :tier="brandingTier"
          :cafe-names="brandingLockedNames"
        >
          Custom card branding (image and colors) comes with the {{ brandingTier }} plan.
          <template v-if="isEdit">The current look stays as it is.</template>
          <template v-else>This card uses the standard look.</template>
        </PlanLocked>

        <fieldset class="kd-loyalty-form__brand" :disabled="brandingLocked">
        <div class="kd-loyalty-form__field">
          <p id="kd-loyalty-art-label" class="kd-loyalty-form__label">Card image</p>
          <p class="kd-loyalty-form__meta">
            JPG, PNG, or WebP under 4 MB. The card is credit-card shaped (1.586 : 1), so the middle of your image shows.
          </p>
          <input
            ref="fileInput"
            class="kd-loyalty-sr"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-labelledby="kd-loyalty-art-label"
            @change="onFile"
          />
          <div v-if="artSrc && artSize" class="kd-loyalty-form__crop">
            <div
              class="kd-loyalty-form__crop-frame"
              :style="{ aspectRatio: `${artSize.width} / ${artSize.height}`, maxWidth: `${Math.round(200 * artSize.width / artSize.height)}px` }"
            >
              <img :src="artSrc" alt="Your card image with the visible area outlined" />
              <span
                class="kd-loyalty-form__crop-box"
                aria-hidden="true"
                :style="{ left: `${crop.left}%`, top: `${crop.top}%`, width: `${crop.width}%`, height: `${crop.height}%` }"
              />
            </div>
            <p class="kd-loyalty-form__meta">The outlined area shows on the card.</p>
          </div>
          <div class="kd-loyalty-form__row">
            <button type="button" class="owner-btn owner-btn--ghost" @click="fileInput?.click()">
              {{ artSrc ? 'Change image' : 'Choose image' }}
            </button>
            <button v-if="artSrc" type="button" class="kd-loyalty-form__text-btn" @click="clearImage">
              Remove image
            </button>
          </div>
          <p v-if="file" class="kd-loyalty-form__meta">{{ file.name }}</p>
          <p v-if="fileError" class="kd-loyalty-form__error" role="alert">{{ fileError }}</p>
        </div>

        <div class="kd-loyalty-form__wells">
          <div class="kd-loyalty-form__well">
            <span id="kd-loyalty-text-label" class="kd-loyalty-form__label">Text color</span>
            <span class="kd-loyalty-form__swatch" :style="{ background: textSwatch }">
              <input
                :value="textSwatch"
                type="color"
                aria-labelledby="kd-loyalty-text-label"
                @input="onColor('textHex', $event)"
              />
            </span>
            <input
              v-model="draft.textHex"
              class="kd-loyalty-form__hex"
              maxlength="7"
              spellcheck="false"
              autocomplete="off"
              placeholder="#FFFFFF"
              aria-label="Text color hex"
              :aria-invalid="showErrors && errors.textHex ? 'true' : undefined"
              :aria-describedby="showErrors && errors.textHex ? 'kd-loyalty-text-error' : undefined"
              @change="draft.textHex = formatHex(draft.textHex)"
            />
            <p v-if="showErrors && errors.textHex" id="kd-loyalty-text-error" class="kd-loyalty-form__error">{{ errors.textHex }}</p>
          </div>
          <div class="kd-loyalty-form__well">
            <span id="kd-loyalty-accent-label" class="kd-loyalty-form__label">Stamp color</span>
            <span class="kd-loyalty-form__swatch" :style="{ background: accentSwatch }">
              <input
                :value="accentSwatch"
                type="color"
                aria-labelledby="kd-loyalty-accent-label"
                @input="onColor('accentHex', $event)"
              />
            </span>
            <input
              v-model="draft.accentHex"
              class="kd-loyalty-form__hex"
              maxlength="7"
              spellcheck="false"
              autocomplete="off"
              placeholder="#D9793B"
              aria-label="Stamp color hex"
              :aria-invalid="showErrors && errors.accentHex ? 'true' : undefined"
              :aria-describedby="showErrors && errors.accentHex ? 'kd-loyalty-accent-error' : undefined"
              @change="draft.accentHex = formatHex(draft.accentHex)"
            />
            <p v-if="showErrors && errors.accentHex" id="kd-loyalty-accent-error" class="kd-loyalty-form__error">{{ errors.accentHex }}</p>
          </div>
        </div>

        <label class="kd-loyalty-form__check">
          <input v-model="draft.scrim" type="checkbox" :disabled="!artSrc" />
          <span>
            Darken the image behind the text
            <span v-if="!artSrc" class="kd-loyalty-form__meta">Add an image first.</span>
          </span>
        </label>
        </fieldset>

        <p v-if="contrastWarning" class="kd-loyalty-form__warn" role="status">{{ contrastWarning }}</p>
      </section>

      <!-- 2. Details -->
      <section v-show="step === 'details'" class="kd-loyalty-form__panel" aria-labelledby="kd-loyalty-step-details">
        <h2 id="kd-loyalty-step-details" ref="headingDetails" tabindex="-1">Details</h2>

        <label class="kd-loyalty-form__field">
          <span class="kd-loyalty-form__label">Card name</span>
          <input
            v-model="draft.name"
            type="text"
            :maxlength="LOYALTY_NAME_MAX"
            placeholder="Kape Card"
            autocomplete="off"
            :aria-invalid="showErrors && errors.name ? 'true' : undefined"
            :aria-describedby="showErrors && errors.name ? 'kd-loyalty-name-error' : undefined"
          />
          <span v-if="showErrors && errors.name" id="kd-loyalty-name-error" class="kd-loyalty-form__error">{{ errors.name }}</span>
        </label>

        <label class="kd-loyalty-form__field">
          <span class="kd-loyalty-form__label">Event (optional)</span>
          <span class="kd-loyalty-form__meta">For a season or promo, like "Christmas 2026".</span>
          <input
            v-model="draft.eventLabel"
            type="text"
            :maxlength="LOYALTY_EVENT_MAX"
            autocomplete="off"
            :aria-invalid="showErrors && errors.eventLabel ? 'true' : undefined"
          />
          <span v-if="showErrors && errors.eventLabel" class="kd-loyalty-form__error">{{ errors.eventLabel }}</span>
        </label>

        <label class="kd-loyalty-form__field">
          <span class="kd-loyalty-form__label">Terms (optional)</span>
          <textarea
            v-model="draft.terms"
            rows="4"
            :maxlength="LOYALTY_TERMS_MAX"
            placeholder="One stamp per drink. Not valid with other promos."
            :aria-invalid="showErrors && errors.terms ? 'true' : undefined"
          />
          <span class="kd-loyalty-form__meta">{{ draft.terms.trim().length }} / {{ LOYALTY_TERMS_MAX }}</span>
          <span v-if="showErrors && errors.terms" class="kd-loyalty-form__error">{{ errors.terms }}</span>
        </label>

        <div class="kd-loyalty-form__dates">
          <label class="kd-loyalty-form__field">
            <span class="kd-loyalty-form__label">Starts</span>
            <input
              v-model="startLocal"
              type="datetime-local"
              :readonly="isLocked('startsAt')"
              :aria-readonly="isLocked('startsAt') ? 'true' : undefined"
              :aria-describedby="isLocked('startsAt') ? 'kd-loyalty-lock-note' : undefined"
            />
          </label>
          <label class="kd-loyalty-form__field">
            <span class="kd-loyalty-form__label">Ends</span>
            <input v-model="endLocal" type="datetime-local" :min="locked ? originalEndLocal : undefined" />
          </label>
        </div>
        <p v-if="isLocked('startsAt')" id="kd-loyalty-lock-note" class="kd-loyalty-form__meta">
          The start is locked. The end can only move later.
        </p>
        <p v-if="showErrors && windowError" class="kd-loyalty-form__error" role="alert">{{ windowError }}</p>
      </section>

      <!-- 3. Rules -->
      <section v-show="step === 'rules'" class="kd-loyalty-form__panel" aria-labelledby="kd-loyalty-step-rules">
        <h2 id="kd-loyalty-step-rules" ref="headingRules" tabindex="-1">Rules</h2>

        <label class="kd-loyalty-form__field kd-loyalty-form__field--short">
          <span class="kd-loyalty-form__label">Stamps to fill the card</span>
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
          <span v-if="showErrors && errors.totalStamps" class="kd-loyalty-form__error">{{ errors.totalStamps }}</span>
        </label>

        <fieldset class="kd-loyalty-form__fieldset" :disabled="isLocked('rewardMode')">
          <legend class="kd-loyalty-form__label">Rewards unlock</legend>
          <div class="kd-loyalty-form__chips">
            <label class="owner-chip" :class="{ 'is-active': draft.rewardMode === 'milestones' }">
              <input v-model="draft.rewardMode" class="kd-loyalty-sr" type="radio" value="milestones" />
              Rewards along the way
            </label>
            <label class="owner-chip" :class="{ 'is-active': draft.rewardMode === 'completion' }">
              <input v-model="draft.rewardMode" class="kd-loyalty-sr" type="radio" value="completion" />
              Reward when the card is full
            </label>
          </div>
        </fieldset>

        <fieldset class="kd-loyalty-form__fieldset">
          <legend class="kd-loyalty-form__label">Rewards</legend>
          <p v-if="isLocked('rewardStamps')" class="kd-loyalty-form__meta">
            Reward stamps are locked. You can still edit the wording.
          </p>
          <ul class="kd-loyalty-form__rewards">
            <li v-for="(reward, index) in draft.rewards" :key="index" class="kd-loyalty-form__reward">
              <div class="kd-loyalty-form__reward-head">
                <label v-if="draft.rewardMode === 'milestones'" class="kd-loyalty-form__field kd-loyalty-form__field--short">
                  <span class="kd-loyalty-form__label">On stamp</span>
                  <select
                    :value="reward.atStamp"
                    :disabled="isLocked('rewardStamps')"
                    @change="onRewardStamp(index, $event)"
                  >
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
                <p v-else class="kd-loyalty-form__label">On the last stamp ({{ draft.totalStamps }})</p>
                <button
                  v-if="draft.rewardMode === 'milestones' && draft.rewards.length > 1 && !isLocked('rewardStamps')"
                  type="button"
                  class="kd-loyalty-form__text-btn"
                  :aria-label="`Remove reward on stamp ${reward.atStamp}`"
                  @click="removeReward(index)"
                >
                  Remove
                </button>
              </div>
              <label class="kd-loyalty-form__field">
                <span class="kd-loyalty-form__label">Reward</span>
                <input
                  v-model="reward.title"
                  type="text"
                  :maxlength="LOYALTY_REWARD_TITLE_MAX"
                  placeholder="Free iced latte"
                  autocomplete="off"
                />
              </label>
              <label class="kd-loyalty-form__field">
                <span class="kd-loyalty-form__label">Details (optional)</span>
                <input
                  v-model="reward.details"
                  type="text"
                  :maxlength="LOYALTY_REWARD_DETAILS_MAX"
                  placeholder="Any size. Add-ons not included."
                  autocomplete="off"
                />
              </label>
            </li>
          </ul>
          <button
            v-if="draft.rewardMode === 'milestones' && !isLocked('rewardStamps')"
            type="button"
            class="owner-btn owner-btn--ghost kd-loyalty-form__add"
            :disabled="openStamps.length === 0"
            @click="addReward"
          >
            Add a reward
          </button>
          <p v-if="showErrors && errors.rewards" class="kd-loyalty-form__error" role="alert">{{ errors.rewards }}</p>
        </fieldset>

        <div class="kd-loyalty-form__dates">
          <label class="kd-loyalty-form__field">
            <span class="kd-loyalty-form__label">Most stamps per visit</span>
            <input
              v-model.number="draft.maxStampsPerVisit"
              type="number"
              inputmode="numeric"
              :min="LOYALTY_PER_VISIT_MIN"
              :max="LOYALTY_PER_VISIT_MAX"
              step="1"
              :aria-invalid="showErrors && errors.maxStampsPerVisit ? 'true' : undefined"
            />
            <span v-if="showErrors && errors.maxStampsPerVisit" class="kd-loyalty-form__error">{{ errors.maxStampsPerVisit }}</span>
          </label>
          <label class="kd-loyalty-form__field">
            <span class="kd-loyalty-form__label">Days to use a reward after the card ends</span>
            <input
              v-model.number="draft.voucherGraceDays"
              type="number"
              inputmode="numeric"
              min="0"
              :max="LOYALTY_GRACE_MAX"
              step="1"
              :aria-invalid="showErrors && errors.voucherGraceDays ? 'true' : undefined"
            />
            <span v-if="showErrors && errors.voucherGraceDays" class="kd-loyalty-form__error">{{ errors.voucherGraceDays }}</span>
          </label>
        </div>

        <label class="kd-loyalty-form__check">
          <input v-model="draft.repeatable" type="checkbox" />
          <span>Start a new card when one is finished</span>
        </label>
      </section>

      <!-- 4. Cafes -->
      <section v-show="step === 'cafes'" class="kd-loyalty-form__panel" aria-labelledby="kd-loyalty-step-cafes">
        <h2 id="kd-loyalty-step-cafes" ref="headingCafes" tabindex="-1">Cafes</h2>

        <p v-if="cafes.length === 0" class="kd-loyalty-form__meta">No approved cafes yet.</p>

        <p v-else-if="cafes.length === 1" class="kd-loyalty-form__one">
          <span class="kd-loyalty-form__label">Cafe</span>
          <span>{{ cafes[0]?.name }}</span>
        </p>

        <template v-else>
          <fieldset class="kd-loyalty-form__fieldset">
            <legend class="kd-loyalty-form__label">Customers collect stamps at</legend>
            <div class="kd-loyalty-form__chips">
              <label
                class="owner-chip"
                :class="{ 'is-active': scope === 'one', 'is-disabled': oneScopeDisabled }"
              >
                <input v-model="scope" class="kd-loyalty-sr" type="radio" value="one" :disabled="oneScopeDisabled" />
                One cafe
              </label>
              <label class="owner-chip" :class="{ 'is-active': scope === 'several', 'is-disabled': !cafeGate.multiAllowed }">
                <input v-model="scope" class="kd-loyalty-sr" type="radio" value="several" :disabled="!cafeGate.multiAllowed" />
                Several
              </label>
              <label class="owner-chip" :class="{ 'is-active': scope === 'all', 'is-disabled': !cafeGate.allAllowed }">
                <input v-model="scope" class="kd-loyalty-sr" type="radio" value="all" :disabled="!cafeGate.allAllowed" />
                All my cafes
              </label>
            </div>
          </fieldset>

          <PlanLocked
            v-if="!cafeGate.multiAllowed || cafeGate.blockedIds.length > 0"
            compact
            feature="Sharing one card across cafes"
            :tier="multiTier"
          >
            <template v-if="!cafeGate.multiAllowed">
              One stamp card shared across cafes comes with the {{ multiTier }} plan. You can still make a separate card for each cafe.
            </template>
            <template v-else>
              Only cafes on the {{ multiTier }} plan can share a card. {{ blockedNames.join(', ') }} can have their own card.
            </template>
          </PlanLocked>

          <label v-if="scope === 'one'" class="kd-loyalty-form__field">
            <span class="kd-loyalty-form__label">Cafe</span>
            <select v-model="oneId" :disabled="lockedShopIds.length > 0">
              <option disabled value="">Choose a cafe</option>
              <option v-for="shop in cafes" :key="shop.id" :value="shop.id">{{ shop.name }}</option>
            </select>
          </label>

          <fieldset v-else-if="scope === 'several'" class="kd-loyalty-form__fieldset">
            <legend class="kd-loyalty-form__label">Cafes</legend>
            <label v-for="shop in cafes" :key="shop.id" class="kd-loyalty-form__check">
              <input
                v-model="severalIds"
                type="checkbox"
                :value="shop.id"
                :disabled="lockedShopIds.includes(shop.id) || cafeGate.blockedIds.includes(shop.id)"
              />
              <span>
                {{ shop.name }}
                <span v-if="lockedShopIds.includes(shop.id)" class="kd-loyalty-form__meta">Customers joined here, so it stays.</span>
                <span v-else-if="cafeGate.blockedIds.includes(shop.id)" class="kd-loyalty-form__meta">Needs the {{ multiTier }} plan to share a card.</span>
              </span>
            </label>
          </fieldset>

          <p v-else class="kd-loyalty-form__meta">
            Every approved cafe you manage, {{ cafes.length }} now. Cafes you add later are not included automatically.
          </p>
        </template>

        <p v-if="otherCafeNames.length" class="kd-loyalty-form__meta">
          Also on this card (managed by someone else): {{ otherCafeNames.join(', ') }}.
        </p>
        <p v-if="selectedNames.length > 1" class="kd-loyalty-form__meta" aria-live="polite">
          One shared card: stamps from any of these cafes count, and rewards redeem at any of them.
        </p>
        <p v-if="showErrors && cafeError" class="kd-loyalty-form__error" role="alert">{{ cafeError }}</p>
      </section>

      <p v-if="showErrors && firstError" class="kd-loyalty-form__error kd-loyalty-form__summary" role="alert">
        {{ firstError }}
      </p>

      <div class="kd-loyalty-form__actions">
        <button v-if="stepIndex > 0" type="button" class="owner-btn owner-btn--ghost" @click="goStep(steps[stepIndex - 1]!.id)">
          Back
        </button>
        <button
          v-if="stepIndex < steps.length - 1"
          type="button"
          :class="isEdit ? 'owner-btn owner-btn--ghost' : 'owner-btn'"
          @click="goNext"
        >
          Next: {{ steps[stepIndex + 1]?.label }}
        </button>
        <button
          v-if="isEdit || stepIndex === steps.length - 1"
          type="submit"
          class="owner-btn"
          :disabled="saving || cafes.length === 0"
          :aria-busy="saving || undefined"
        >
          <OwnerBusyLabel :busy="saving">
            {{ saving ? 'Saving…' : submitLabel }}
          </OwnerBusyLabel>
        </button>
      </div>
    </div>
  </form>
</template>

<script lang="ts" setup>
import { Lock } from 'lucide-vue-next'
import LoyaltyCardPreview from '~/components/loyalty/LoyaltyCardPreview.vue'
import OwnerBusyLabel from '~/components/owner-portal/OwnerBusyLabel.vue'
import PlanLocked from '~/components/plan/PlanLocked.vue'
import type { ShopRow } from '~/types/shop'
import type { LoyaltyCardDraft, LoyaltyLockedField, LoyaltyShopScope, OwnerLoyaltyCard } from '~/types/loyalty'
import { fromLocalInput, toLocalInput } from '~/utils/admin-nav'
import { formatCafeThemeHex, parseCafeThemeHex } from '~/utils/cafe-theme'
import {
  LOYALTY_DEFAULT_ACCENT_HEX,
  LOYALTY_DEFAULT_TEXT_HEX,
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
  loyaltyShopIds,
} from '~/utils/loyalty-cards'
import { loyaltyCoverCrop, loyaltyFaceBackdropHex, loyaltyViewFromDraft, rgbToHex } from '~/utils/loyalty-face'
import {
  OWNER_LOYALTY_STEPS,
  loyaltyDraftFromCard,
  loyaltyEndsEarlierError,
  loyaltyScopeForCard,
  newLoyaltyDraft,
  openRewardStamps,
  syncLoyaltyRewards,
  type OwnerLoyaltyFormSubmit,
  type OwnerLoyaltyStep,
} from '~/utils/owner-loyalty'
import { publicObjectUrl, shopLogoUrl } from '~/utils/shop-mapper'
import { cardCafeGate } from '~/utils/plan-ui'

const props = withDefaults(defineProps<{
  /** Approved cafes the owner manages. */
  cafes: ShopRow[]
  /** Card being edited; omit for a new card. */
  card?: OwnerLoyaltyCard | null
  saving?: boolean
  submitLabel?: string
  /** Cafes whose plan allows custom branding; null = not gated (plan data unavailable). */
  brandingIds?: string[] | null
  brandingTier?: string
  /** Cafes whose plan allows sharing one card; null = not gated. */
  shareableIds?: string[] | null
  multiTier?: string
}>(), {
  card: null,
  saving: false,
  submitLabel: 'Save stamp card',
  brandingIds: null,
  brandingTier: 'Pro',
  shareableIds: null,
  multiTier: 'Chain',
})

const emit = defineEmits<{
  submit: [payload: OwnerLoyaltyFormSubmit]
  invalid: [message: string]
}>()

const config = useRuntimeConfig()
const publicBase = String(config.public.r2PublicBaseUrl || '')

const steps = OWNER_LOYALTY_STEPS
const step = ref<OwnerLoyaltyStep>('design')
const stepIndex = computed(() => steps.findIndex((item) => item.id === step.value))
const showErrors = ref(false)
const flipped = ref(false)

const isEdit = computed(() => Boolean(props.card?.id))
const locked = computed(() => Boolean(props.card?.locked))
const lockedSet = computed(() => new Set<LoyaltyLockedField>(lockedFields(locked.value)))
const isLocked = (field: LoyaltyLockedField) => lockedSet.value.has(field)
const lockedReason = loyaltyLockedReason()

const draft = reactive<LoyaltyCardDraft>(props.card ? loyaltyDraftFromCard(props.card) : newLoyaltyDraft())
const originalEndsAt = props.card?.ends_at ?? null
const originalEndLocal = originalEndsAt ? toLocalInput(new Date(originalEndsAt)) : undefined

// --- Dates (datetime-local in the browser's zone) ---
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
  // Suggest a stamp halfway along rather than stamp 1.
  const half = Math.ceil(draft.totalStamps / 2)
  const next = openStamps.value.find((stampNo) => stampNo >= half) ?? openStamps.value[0]
  if (!next) return
  draft.rewards = [...draft.rewards, { atStamp: next, title: '', details: '' }]
    .sort((a, b) => a.atStamp - b.atStamp)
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
  if (artSrc.value && !draft.scrim) return 'Check the preview: if the text is hard to read on your image, turn on the dark scrim.'
  return null
})

// --- Cafes ---
const cafeIds = computed(() => props.cafes.map((shop) => shop.id))
const cardShopIds = computed(() => props.card?.shops.map((shop) => shop.id) ?? [])
const lockedShopIds = computed(() => (
  locked.value ? cardShopIds.value.filter((id) => cafeIds.value.includes(id)) : []
))
const otherCafeNames = computed(() => props.card?.shops.filter((shop) => !shop.owned).map((shop) => shop.name) ?? [])
const oneScopeDisabled = computed(() => lockedShopIds.value.length > 1)
const cafeGate = computed(() => (
  props.shareableIds === null
    ? { multiAllowed: true, allAllowed: true, blockedIds: [] as string[] }
    : cardCafeGate({ cafeIds: cafeIds.value, shareableIds: props.shareableIds, cardShopIds: cardShopIds.value })
))
const blockedNames = computed(() => props.cafes.filter((shop) => cafeGate.value.blockedIds.includes(shop.id)).map((shop) => shop.name))

const scope = ref<LoyaltyShopScope>(
  props.card ? loyaltyScopeForCard(cafeIds.value, cardShopIds.value) : 'one',
)
const oneId = ref('')
const severalIds = ref<string[]>([])

watch(() => props.cafes, (next) => {
  const owned = next.map((shop) => shop.id)
  const onCard = cardShopIds.value.filter((id) => owned.includes(id))
  if (props.card && onCard.length) {
    severalIds.value = [...new Set([...onCard, ...severalIds.value.filter((id) => owned.includes(id))])]
    if (!oneId.value || !owned.includes(oneId.value)) oneId.value = onCard[0] ?? ''
    scope.value = loyaltyScopeForCard(owned, onCard)
  } else {
    if (!oneId.value || !owned.includes(oneId.value)) oneId.value = owned[0] ?? ''
    if (!severalIds.value.length && owned[0]) severalIds.value = [owned[0]]
  }
}, { immediate: true })

const allCafes = computed(() => props.cafes.length > 1 && scope.value === 'all')
const selectedIds = computed(() => loyaltyShopIds({
  ownedIds: cafeIds.value,
  scope: props.cafes.length > 1 ? scope.value : 'one',
  oneId: props.cafes.length === 1 ? (props.cafes[0]?.id ?? '') : oneId.value,
  severalIds: severalIds.value,
}))
const selectedNames = computed(() => {
  const byId = new Map(props.cafes.map((shop) => [shop.id, shop.name]))
  return [...selectedIds.value.map((id) => byId.get(id) ?? ''), ...otherCafeNames.value].filter(Boolean)
})
// --- Plan gates ---
const brandingLockedIds = computed(() => (
  props.brandingIds === null ? [] : selectedIds.value.filter((id) => !props.brandingIds!.includes(id))
))
const brandingLocked = computed(() => brandingLockedIds.value.length > 0)
const brandingLockedNames = computed(() => (
  props.cafes.length > 1 ? props.cafes.filter((shop) => brandingLockedIds.value.includes(shop.id)).map((shop) => shop.name) : []
))
/** A new card on a plan without branding goes out with the standard look (the server compares against it). */
const resetBranding = () => {
  file.value = null
  revokeBlob()
  if (fileInput.value) fileInput.value.value = ''
  fileError.value = ''
  draft.backgroundKey = null
  draft.textHex = LOYALTY_DEFAULT_TEXT_HEX
  draft.accentHex = LOYALTY_DEFAULT_ACCENT_HEX
  draft.scrim = false
}
watch(brandingLocked, (lockedNow) => {
  if (lockedNow && !isEdit.value) resetBranding()
}, { immediate: true })
watch(cafeGate, (gate) => {
  if (!gate.multiAllowed && scope.value !== 'one' && lockedShopIds.value.length <= 1) scope.value = 'one'
  else if (!gate.allAllowed && scope.value === 'all') scope.value = 'several'
  if (gate.blockedIds.length && scope.value === 'several') {
    const kept = severalIds.value.filter((id) => !gate.blockedIds.includes(id))
    if (kept.length !== severalIds.value.length) severalIds.value = kept.length ? kept : severalIds.value
  }
}, { immediate: true })

const firstSelectedShop = computed(() => props.cafes.find((shop) => shop.id === selectedIds.value[0]) ?? null)

const cafeError = computed(() => {
  const missing = loyaltyCafeError(selectedIds.value)
  if (missing) return missing
  const kept = new Set(selectedIds.value)
  if (lockedShopIds.value.some((id) => !kept.has(id))) return 'Customers already joined, so you can add cafes but not remove them.'
  return null
})

// --- Validation ---
const errors = computed(() => loyaltyCardErrors(draft))
const windowError = computed(() => errors.value.window ?? loyaltyEndsEarlierError(originalEndsAt, draft.endsAt, locked.value))

const stepErrors = computed<Record<OwnerLoyaltyStep, (string | null)[]>>(() => ({
  design: [fileError.value || null, errors.value.textHex, errors.value.accentHex],
  details: [errors.value.name, errors.value.eventLabel, errors.value.terms, windowError.value],
  rules: [errors.value.totalStamps, errors.value.rewards, errors.value.maxStampsPerVisit, errors.value.voucherGraceDays],
  cafes: [cafeError.value],
}))
const stepHasError = (id: OwnerLoyaltyStep) => stepErrors.value[id].some(Boolean)
const firstError = computed(() => {
  for (const item of steps) {
    const found = stepErrors.value[item.id].find(Boolean)
    if (found) return found
  }
  return null
})

// --- Steps ---
const headingDesign = ref<HTMLElement | null>(null)
const headingDetails = ref<HTMLElement | null>(null)
const headingRules = ref<HTMLElement | null>(null)
const headingCafes = ref<HTMLElement | null>(null)
const headingFor = (id: OwnerLoyaltyStep) => ({
  design: headingDesign,
  details: headingDetails,
  rules: headingRules,
  cafes: headingCafes,
}[id].value)

const goStep = (id: OwnerLoyaltyStep, focus = true) => {
  step.value = id
  if (focus) void nextTick(() => headingFor(id)?.focus({ preventScroll: false }))
}

const goNext = () => {
  if (stepHasError(step.value)) {
    showErrors.value = true
    emit('invalid', stepErrors.value[step.value].find(Boolean) || 'Check this step.')
    return
  }
  const next = steps[stepIndex.value + 1]
  if (next) goStep(next.id)
}

const onSubmit = () => {
  if (!isEdit.value && stepIndex.value < steps.length - 1) {
    goNext()
    return
  }
  showErrors.value = true
  const bad = steps.find((item) => stepHasError(item.id))
  if (bad) {
    goStep(bad.id)
    emit('invalid', firstError.value || 'Check the card.')
    return
  }
  emit('submit', {
    draft: {
      ...draft,
      textHex: formatHex(draft.textHex),
      accentHex: formatHex(draft.accentHex),
      rewards: draft.rewards.map((reward) => ({ ...reward })),
    },
    shopIds: selectedIds.value,
    allCafes: allCafes.value,
    backgroundFile: file.value,
  })
}

// --- Preview ---
const previewLogo = computed(() => (firstSelectedShop.value ? shopLogoUrl(firstSelectedShop.value, publicBase) : null))
const previewView = computed(() => ({
  ...loyaltyViewFromDraft(draft, {
    backgroundSrc: artSrc.value || null,
    cafeNames: selectedNames.value,
  }),
  // A resolved URL; LoyaltyCardFace prefers cafeLogoSrc over a key.
  cafeLogoSrc: previewLogo.value,
}))

/** After a successful save the parent clears the picked file (it is uploaded now). */
const markSaved = (backgroundKey: string | null) => {
  file.value = null
  revokeBlob()
  draft.backgroundKey = backgroundKey
  if (fileInput.value) fileInput.value.value = ''
  showErrors.value = false
}

defineExpose({ markSaved })

onBeforeUnmount(() => {
  revokeBlob()
})
</script>

<style scoped>
.kd-loyalty-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas:
    'preview'
    'main';
  gap: 24px;
  width: 100%;
}

.kd-loyalty-form__preview {
  grid-area: preview;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  max-width: 420px;
  justify-self: center;
}

.kd-loyalty-form__main {
  grid-area: main;
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

@media (min-width: 1024px) {
  .kd-loyalty-form {
    grid-template-columns: minmax(0, 1fr) minmax(320px, 400px);
    grid-template-areas: 'main preview';
    align-items: start;
  }

  .kd-loyalty-form__preview {
    position: sticky;
    top: 16px;
  }
}

.kd-loyalty-form__steps ol {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.kd-loyalty-form__step {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 14px 0 8px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: transparent;
  color: var(--kd-ink);
  font: inherit;
  font-size: 0.7875rem;
  cursor: pointer;
}

.kd-loyalty-form__step-num {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 50%;
  font-size: 0.75rem;
  font-weight: 700;
}

.kd-loyalty-form__step.is-active {
  border-color: var(--kd-accent);
  background: var(--kd-accent);
  font-weight: 700;
}

.kd-loyalty-form__step.is-active .kd-loyalty-form__step-num {
  border-color: var(--kd-ink);
}

.kd-loyalty-form__step.has-error:not(.is-active) {
  border-color: var(--kd-destructive);
  color: var(--kd-destructive);
}

.kd-loyalty-form__panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 20px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #faf8f5;
}

.kd-loyalty-form__panel h2 {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
}

.kd-loyalty-form__panel h2:focus {
  outline: none;
}

.kd-loyalty-form__panel h2:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
  border-radius: 4px;
}

.kd-loyalty-form__field {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
  min-width: 0;
}

.kd-loyalty-form__field--short {
  max-width: 220px;
}

.kd-loyalty-form__label {
  margin: 0;
  padding: 0;
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1.3;
}

.kd-loyalty-form__meta,
.kd-loyalty-form__hint {
  margin: 0;
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.75rem;
  font-weight: 400;
  line-height: 1.3;
}

.kd-loyalty-form__hint {
  text-align: center;
}

.kd-loyalty-form__field input[type='text'],
.kd-loyalty-form__field input[type='number'],
.kd-loyalty-form__field input[type='datetime-local'],
.kd-loyalty-form__field select,
.kd-loyalty-form__field textarea,
.kd-loyalty-form__hex {
  box-sizing: border-box;
  width: 100%;
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #f2f2f2;
  color: var(--kd-ink);
  font: inherit;
  font-size: 0.95rem;
  caret-color: var(--kd-primary);
}

.kd-loyalty-form__field textarea {
  padding: 12px 14px;
  line-height: 1.4;
  resize: vertical;
}

.kd-loyalty-form__field input[readonly],
.kd-loyalty-form__field select:disabled {
  background: color-mix(in srgb, var(--kd-ink) 6%, #faf8f5);
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  cursor: not-allowed;
}

.kd-loyalty-form__field [aria-invalid='true'],
.kd-loyalty-form__hex[aria-invalid='true'] {
  border-color: var(--kd-destructive);
}

.kd-loyalty-form__row,
.kd-loyalty-form__actions,
.kd-loyalty-form__chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}

.kd-loyalty-form__actions {
  justify-content: flex-end;
}

.kd-loyalty-form__dates {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px;
}

.kd-loyalty-form__wells {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 16px;
}

.kd-loyalty-form__well {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  grid-template-areas:
    'label label'
    'swatch hex'
    'error error';
  align-items: center;
  gap: 6px 10px;
}

.kd-loyalty-form__well > .kd-loyalty-form__label {
  grid-area: label;
}

.kd-loyalty-form__well > .kd-loyalty-form__error {
  grid-area: error;
}

.kd-loyalty-form__swatch {
  grid-area: swatch;
  position: relative;
  width: 44px;
  height: 44px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  overflow: hidden;
}

.kd-loyalty-form__swatch:focus-within {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.kd-loyalty-form__swatch input[type='color'] {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  opacity: 0;
  cursor: pointer;
}

.kd-loyalty-form__hex {
  grid-area: hex;
  max-width: 9rem;
  font-variant-numeric: tabular-nums;
  text-transform: uppercase;
}

.kd-loyalty-form__check {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  font-size: 0.7875rem;
  font-weight: 700;
  line-height: 1.3;
}

.kd-loyalty-form__check > span {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.kd-loyalty-form__check input {
  flex: 0 0 auto;
  width: 20px;
  height: 20px;
  margin: 0;
  accent-color: var(--kd-primary);
}

.kd-loyalty-form__fieldset {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.kd-loyalty-form__fieldset legend {
  margin-bottom: 6px;
}

.kd-loyalty-form__fieldset:disabled .owner-chip,
.owner-chip.is-disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.kd-loyalty-form__chips .owner-chip {
  cursor: pointer;
}

.kd-loyalty-form__chips .owner-chip:focus-within {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.kd-loyalty-form__rewards {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.kd-loyalty-form__reward {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 16%, transparent);
  border-radius: 16px;
}

.kd-loyalty-form__reward-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px;
}

.kd-loyalty-form__add {
  align-self: flex-start;
}

.kd-loyalty-form__crop {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.kd-loyalty-form__crop-frame {
  position: relative;
  width: 100%;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 8px;
  background: #f2f2f2;
}

.kd-loyalty-form__crop-frame img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: fill;
  opacity: 0.55;
}

.kd-loyalty-form__crop-box {
  position: absolute;
  box-sizing: border-box;
  border: 2px dashed var(--kd-ink);
  outline: 2px dashed #faf8f5;
  outline-offset: -4px;
}

.kd-loyalty-form__one {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  font-size: 0.95rem;
}

.kd-loyalty-form__brand {
  display: flex;
  flex-direction: column;
  gap: inherit;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.kd-loyalty-form__brand:disabled {
  opacity: 0.55;
}

.kd-loyalty-form__locked {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--kd-accent) 60%, transparent);
  border-radius: 16px;
  background: color-mix(in srgb, var(--kd-accent) 14%, #faf8f5);
  font-size: 0.7875rem;
  line-height: 1.35;
}

.kd-loyalty-form__locked svg {
  flex: 0 0 auto;
  margin-top: 1px;
}

.kd-loyalty-form__warn,
.kd-loyalty-form__error {
  margin: 0;
  font-size: 0.7875rem;
  font-weight: 700;
  line-height: 1.3;
}

.kd-loyalty-form__warn {
  padding: 10px 12px;
  border-left: 3px solid var(--kd-accent);
  background: color-mix(in srgb, var(--kd-accent) 12%, #faf8f5);
}

.kd-loyalty-form__error {
  color: var(--kd-destructive);
}

.kd-loyalty-form__text-btn {
  min-height: 44px;
  padding: 0 4px;
  border: 0;
  background: transparent;
  color: var(--kd-ink);
  font: inherit;
  font-size: 0.7875rem;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.kd-loyalty-form__step:focus-visible,
.kd-loyalty-form__text-btn:focus-visible,
.kd-loyalty-form__field input:focus-visible,
.kd-loyalty-form__field select:focus-visible,
.kd-loyalty-form__field textarea:focus-visible,
.kd-loyalty-form__hex:focus-visible,
.kd-loyalty-form__check input:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

:root.is-android .kd-loyalty-form__step,
:root.is-android .kd-loyalty-form__text-btn,
:root.is-android .kd-loyalty-form__check,
:root.is-android .kd-loyalty-form__field input,
:root.is-android .kd-loyalty-form__field select,
:root.is-android .kd-loyalty-form__hex,
:root.is-android .kd-loyalty-form__swatch {
  min-height: 48px;
}

.kd-loyalty-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

::selection {
  background: var(--kd-accent);
  color: var(--kd-ink);
}
</style>
