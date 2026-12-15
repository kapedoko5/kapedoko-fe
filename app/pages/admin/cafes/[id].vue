<template>
  <IonPage>
    <AdminShell
      layout="cafe"
      :title="shop?.name || 'Edit cafe'"
      lede="Changes go live for approved cafes. Hidden cafes stay off Home and Map until you publish them."
      :status="pageStatus"
      :error="pageError"
    >
      <template v-if="shop" #actions>
        <NuxtLink v-if="shop.status === 'approved'" class="admin-btn admin-btn--ghost" :to="`/admin/audits/${shop.id}`">
          Audits
        </NuxtLink>
        <button
          v-if="shop.status === 'approved'"
          type="button"
          class="admin-btn admin-btn--ghost"
          :disabled="saving || acting"
          @click="askAction('unpublish')"
        >
          Unpublish
        </button>
        <button
          v-else-if="shop.status === 'hidden'"
          type="button"
          class="admin-btn"
          :disabled="saving || acting"
          @click="askAction('publish')"
        >
          Publish
        </button>
        <button
          type="button"
          class="admin-btn admin-btn--danger"
          :disabled="saving || acting"
          @click="askAction('delete')"
        >
          Delete
        </button>
      </template>
      <div v-if="shop" class="cafe-editor">
        <p class="editor-status" :class="`editor-status--${shop.status}`">
          <span class="editor-status__mark" aria-hidden="true">
            <span class="editor-status__dot" />
          </span>
          <span class="editor-status__label">Status</span>
          <span class="editor-status__word">{{ statusWord(shop.status) }}</span>
        </p>
        <aside v-if="nameReviewCopy" class="name-review" role="status">
          <p>{{ nameReviewCopy }}</p>
          <div class="name-review__actions">
            <button
              type="button"
              class="admin-btn"
              :disabled="saving || acting"
              @click="askNameReview(true)"
            >
              Accept name
            </button>
            <button
              type="button"
              class="admin-btn admin-btn--ghost"
              :disabled="saving || acting"
              @click="askNameReview(false)"
            >
              Reject name
            </button>
          </div>
        </aside>
        <CafeOwnerCard
          desk
          admin
          :shop-id="shop.id"
          :cafe-name="shop.name"
          @transferred="onOwnerTransferred"
          @claim-removed="onClaimRemoved"
        />
        <AdminCafePlanCard :key="`plan-${shop.id}`" :shop-id="shop.id" />
        <section class="cafe-type" aria-labelledby="cafe-type-title">
          <div class="cafe-type__mast">
            <h3 id="cafe-type-title">Cafe type</h3>
            <p id="cafe-type-lede" class="cafe-type__lede">{{ cafeTypeLede() }}</p>
          </div>
          <div
            class="cafe-type__options"
            role="radiogroup"
            aria-labelledby="cafe-type-title"
            aria-describedby="cafe-type-lede"
            :aria-busy="savingKind"
          >
            <label
              v-for="choice in kindChoices"
              :key="choice"
              class="cafe-type__option"
              :class="[`cafe-type__option--${choice}`, { 'is-checked': currentKind === choice }]"
            >
              <input
                type="radio"
                name="cafe-type"
                :value="choice"
                :checked="currentKind === choice"
                :disabled="savingKind || saving || acting"
                @change="onKindChange(choice)"
              />
              <span class="cafe-type__swatch" aria-hidden="true" />
              <span>{{ cafeTypeOptionLabel(choice) }}</span>
            </label>
          </div>
          <p v-if="kindError" class="admin-error" role="alert">{{ kindError }}</p>
        </section>
        <p v-if="formError" class="admin-error" role="alert">{{ formError }}</p>
        <AdminCafeForm
          :key="`${shop.id}-${shop.updated_at}`"
          :shop="shop"
          :live-poster="livePoster"
          :saving="saving || acting"
          submit-label="Save changes"
          @save="onSave"
          @take-down-poster="askTakeDownPoster"
        />
      </div>
      <AdminConfirmDialog
        :open="Boolean(pending) || Boolean(pendingPoster) || pendingNameReview !== null"
        :variant="pendingPoster || pendingNameReview === false
          ? 'destructive'
          : pending ? cafeDeskConfirmVariant(pending) : 'default'"
        :title="pendingPoster && shop
          ? adminTakeDownPosterTitle(shop.name)
          : pendingNameReview !== null && shop && pendingName
            ? pendingNameReview
              ? nameReviewAcceptTitle(shop.name, pendingName)
              : nameReviewRejectTitle(pendingName)
            : shop && pending ? cafeDeskConfirmTitle(pending, shop.name) : ''"
        :message="pendingPoster
          ? adminTakeDownPosterMessage()
          : pendingNameReview !== null && shop
            ? pendingNameReview ? nameReviewAcceptMessage() : nameReviewRejectMessage(shop.name)
            : pending ? cafeDeskConfirmMessage(pending) : ''"
        :confirm-label="pendingPoster
          ? 'Take down'
          : pendingNameReview === true
            ? 'Accept name'
            : pendingNameReview === false
              ? 'Reject name'
              : pending ? cafeDeskConfirmAction(pending) : ''"
        :busy-label="pendingPoster
          ? 'Taking down…'
          : pendingNameReview === true
            ? 'Accepting…'
            : pendingNameReview === false
              ? 'Rejecting…'
              : pending ? cafeDeskBusyLabel(pending) : ''"
        :busy="acting"
        @confirm="confirmPending"
        @cancel="cancelPending"
      />
    </AdminShell>
  </IonPage>
</template>

<script lang="ts" setup>
import { useIonRouter } from '@ionic/vue'
import AdminCafeForm from '~/components/admin/AdminCafeForm.vue'
import AdminCafePlanCard from '~/components/admin/AdminCafePlanCard.vue'
import AdminConfirmDialog from '~/components/admin/AdminConfirmDialog.vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import CafeOwnerCard from '~/components/cafe/CafeOwnerCard.vue'
import type { ShopRow } from '~/types/shop'
import {
  adminTakeDownPosterMessage,
  adminTakeDownPosterTitle,
  cafeDeskBusyLabel,
  cafeDeskConfirmAction,
  cafeDeskConfirmMessage,
  cafeDeskConfirmTitle,
  cafeDeskConfirmVariant,
  cafeDeskDoneCopy,
  shopStatusWord,
  type CafeDeskAction,
} from '~/utils/admin-shop'
import type { ShopPosterRow } from '~/utils/owner-ads'
import { removeClaimDoneCopy } from '~/utils/admin-claim-removal'
import { transferOwnershipDoneCopy } from '~/utils/shop-claims'
import {
  adminNameReviewCopy,
  nameReviewAcceptMessage,
  nameReviewAcceptTitle,
  nameReviewRejectMessage,
  nameReviewRejectTitle,
  shopPendingName,
} from '~/utils/shop-name-review'
import { adminActionErrorMessage } from '~/utils/admin-feedback'
import {
  cafeKindChoice,
  cafeTypeLede,
  cafeTypeOptionLabel,
  shopChainDoneCopy,
  shopChainDoneTitle,
  shopChainErrorFallback,
  type CafeKindChoice,
} from '~/utils/admin-shop-chain'
import { shopIdFromRoute } from '~/utils/approved-shops'

definePageMeta({
  middleware: ['auth', 'admin'],
})

const route = useRoute()
const ionRouter = useIonRouter()
const admin = useAdminData()
const { error, updateShop, moderate, deleteShop, fetchShopPoster, publishShopPoster, endShopPoster, reviewOwnerShopName, setShopChain } = admin
const toast = useAdminToast()
const saving = ref(false)
const acting = ref(false)
const pending = ref<Extract<CafeDeskAction, 'publish' | 'unpublish' | 'delete'> | null>(null)
const formError = ref('')
const shop = ref<ShopRow | null>(null)
const livePoster = ref<ShopPosterRow | null>(null)
const pendingPoster = ref<ShopPosterRow | null>(null)
const pendingNameReview = ref<boolean | null>(null)
const lookingUp = ref(true)
const savingKind = ref(false)
const kindError = ref('')
const kindChoices: CafeKindChoice[] = ['local', 'chain']
const currentKind = computed(() => cafeKindChoice(shop.value?.is_chain))

function resolveShopId(): string {
  const param = route.params.id
  const href = import.meta.client
    ? `${window.location.pathname}${window.location.hash}${window.location.search}`
    : ''
  return (
    shopIdFromRoute(route.fullPath, param)
    || shopIdFromRoute(route.path, param)
    || shopIdFromRoute(String(ionRouter.routeInfo?.pathname || ''), param)
    || shopIdFromRoute(href, param)
  )
}

const pageStatus = computed(() => {
  if (lookingUp.value) return 'loading'
  if (!shop.value) return 'error'
  return 'ready'
})

const statusWord = shopStatusWord
const pendingName = computed(() => shop.value ? shopPendingName(shop.value) : null)
const nameReviewCopy = computed(() => shop.value ? adminNameReviewCopy(shop.value) : null)

const pageError = computed(() => {
  if (shop.value) return error.value
  if (lookingUp.value) return ''
  return error.value || 'That cafe was not found.'
})

const loadCurrent = async () => {
  lookingUp.value = true
  error.value = ''
  let id = resolveShopId()
  if (!id && import.meta.client) {
    await nextTick()
    id = resolveShopId()
  }
  if (!id) {
    shop.value = null
    lookingUp.value = false
    return
  }
  try {
    shop.value = await admin.fetchShop(id)
    livePoster.value = shop.value ? await fetchShopPoster(shop.value.id) : null
  } catch (err) {
    shop.value = null
    livePoster.value = null
    error.value = err instanceof Error ? err.message : 'Could not load this cafe.'
  } finally {
    lookingUp.value = false
  }
}

const onOwnerTransferred = (payload: { cafeName: string; personName: string }) => {
  toast.success('Ownership transferred', transferOwnershipDoneCopy(payload.cafeName, payload.personName))
}

const onClaimRemoved = (payload: { cafeName: string }) => {
  toast.success('Claim removed', removeClaimDoneCopy(payload.cafeName))
}

// Saves at once. Only is_chain is patched locally: copying the returned
// updated_at would remount AdminCafeForm (keyed on it) and drop unsaved edits.
const onKindChange = async (choice: CafeKindChoice) => {
  const current = shop.value
  if (!current || savingKind.value) return
  const next = choice === 'chain'
  const previous = current.is_chain === true
  if (next === previous) return
  kindError.value = ''
  savingKind.value = true
  shop.value = { ...current, is_chain: next }
  try {
    await setShopChain([current.id], next)
    toast.success(shopChainDoneTitle(next), shopChainDoneCopy(current.name, next))
  } catch (err) {
    if (shop.value?.id === current.id) shop.value = { ...shop.value, is_chain: previous }
    kindError.value = adminActionErrorMessage(err, shopChainErrorFallback())
    toast.error('Could not change the cafe type', kindError.value)
  } finally {
    savingKind.value = false
  }
}

const onSave = async (payload: Parameters<typeof updateShop>[1]) => {
  if (!shop.value) return
  saving.value = true
  formError.value = ''
  try {
    shop.value = await updateShop(shop.value.id, payload)
    if (payload.posterFile) {
      livePoster.value = await publishShopPoster(shop.value.id, payload.posterFile)
    }
    toast.success('Changes saved', `${shop.value.name} is up to date.`)
  } catch (err) {
    formError.value = adminActionErrorMessage(err, 'Could not save this cafe.')
    toast.error('Could not save this cafe', formError.value)
  } finally {
    saving.value = false
  }
}

const askAction = (action: Extract<CafeDeskAction, 'publish' | 'unpublish' | 'delete'>) => {
  if (!shop.value || saving.value || acting.value) return
  pendingPoster.value = null
  pendingNameReview.value = null
  pending.value = action
}

const askNameReview = (accept: boolean) => {
  if (!shop.value || saving.value || acting.value || !pendingName.value) return
  pending.value = null
  pendingPoster.value = null
  pendingNameReview.value = accept
}

const askTakeDownPoster = (poster: ShopPosterRow) => {
  if (!shop.value || saving.value || acting.value) return
  pending.value = null
  pendingNameReview.value = null
  pendingPoster.value = poster
}

const cancelPending = () => {
  if (acting.value) return
  pending.value = null
  pendingPoster.value = null
  pendingNameReview.value = null
}

const confirmPending = async () => {
  const poster = pendingPoster.value
  const action = pending.value
  const nameReview = pendingNameReview.value
  const current = shop.value
  if ((!action && !poster && nameReview === null) || !current || acting.value) return
  acting.value = true
  try {
    if (nameReview !== null) {
      shop.value = await reviewOwnerShopName(current.id, nameReview)
      pendingNameReview.value = null
      toast.success(
        nameReview ? 'Name accepted' : 'Name rejected',
        nameReview
          ? `${shop.value.name} is now the live name.`
          : `${shop.value.name} stays the live name.`,
      )
      return
    }
    if (poster) {
      await endShopPoster(poster.id)
      livePoster.value = null
      pendingPoster.value = null
      toast.success('Poster taken down', `${current.name} no longer shows a poster.`)
      return
    }
    if (!action) return
    if (action === 'delete') {
      await deleteShop(current)
      pending.value = null
      toast.success('Cafe deleted', cafeDeskDoneCopy('delete', current.name))
      await navigateTo('/admin/cafes')
      return
    }
    const next = action === 'unpublish' ? 'hidden' : 'approved'
    shop.value = await moderate(current, next)
    toast.success(action === 'unpublish' ? 'Unpublished' : 'Published', cafeDeskDoneCopy(action, current.name))
    pending.value = null
  } catch (err) {
    const fallback = poster
      ? 'Could not take down this poster.'
      : nameReview !== null
        ? 'Could not review this name.'
        : action === 'delete' ? 'Could not delete this cafe.' : 'Could not update this cafe.'
    toast.error(poster ? 'Could not take down' : nameReview !== null ? 'Could not review this name' : action === 'delete' ? 'Could not delete' : 'Could not update this cafe', err, fallback)
  } finally {
    acting.value = false
  }
}

onMounted(() => {
  void loadCurrent()
})

watch(
  () => [route.fullPath, route.path, route.params.id],
  () => {
    void loadCurrent()
  },
)
</script>

<style scoped>
.cafe-editor {
  display: flex;
  flex-direction: column;
  gap: 24px;
  caret-color: var(--kd-primary);
}

.name-review {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
  padding: 16px;
  border: 1px solid color-mix(in srgb, var(--kd-accent) 50%, transparent);
  border-radius: 16px;
  background: color-mix(in srgb, var(--kd-accent) 14%, #faf8f5);
}

.name-review p {
  margin: 0;
  line-height: 1.4;
}

.name-review__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.cafe-type {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
  padding: 20px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: #faf8f5;
  color: var(--kd-ink);
}

.cafe-type__mast {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.cafe-type__mast h3,
.cafe-type__lede {
  margin: 0;
}

.cafe-type__mast h3 {
  font-size: 1.125rem;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: -0.03em;
}

.cafe-type__lede {
  color: color-mix(in srgb, var(--kd-ink) 78%, #faf8f5);
  font-size: 0.75rem;
  line-height: 1.3;
}

.cafe-type__options {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.cafe-type__option {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: transparent;
  font-size: 0.875rem;
  font-weight: 700;
  cursor: pointer;
}

.cafe-type__option input {
  position: absolute;
  opacity: 0;
  inset: 0;
  margin: 0;
  cursor: inherit;
}

.cafe-type__option:has(input:focus-visible) {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.cafe-type__option:has(input:disabled) {
  cursor: progress;
  opacity: 0.7;
}

.cafe-type__option.is-checked {
  border-color: var(--kd-primary);
  box-shadow: inset 0 0 0 1px var(--kd-primary);
}

.cafe-type__option--chain.is-checked {
  border-color: var(--kd-ink);
  box-shadow: inset 0 0 0 1px var(--kd-ink);
}

.cafe-type__swatch {
  flex: none;
  width: 14px;
  height: 14px;
  border: 2px solid var(--kd-white);
  border-radius: 4px;
  background: var(--kd-primary);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--kd-ink) 22%, transparent);
}

.cafe-type__option--chain .cafe-type__swatch {
  border-radius: 999px;
  background: #372d25;
}

.cafe-editor :deep(.cafe-owner--desk) {
  width: 100%;
}

.cafe-editor ::selection {
  background: var(--kd-accent);
  color: var(--kd-ink);
}

.editor-status {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  width: fit-content;
  max-width: 100%;
  min-height: 40px;
  margin: 0;
  padding: 6px 14px 6px 8px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #faf8f5;
  color: var(--kd-ink);
  line-height: 1.2;
}

.editor-status__mark {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: 1.5px solid currentColor;
  border-radius: 16px;
  flex: 0 0 auto;
}

.editor-status__dot {
  width: 8px;
  height: 8px;
  border-radius: 16px;
  background: currentColor;
}

.editor-status__label {
  color: var(--kd-ink);
  font-size: 0.75rem;
  font-weight: 700;
}

.editor-status__word {
  font-size: 0.95rem;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.editor-status--approved {
  border-color: color-mix(in srgb, var(--kd-primary) 48%, #faf8f5);
  background: color-mix(in srgb, var(--kd-primary) 10%, #faf8f5);
  color: var(--kd-primary);
}

.editor-status--approved .editor-status__word {
  color: var(--kd-primary);
}

.editor-status--pending {
  border-color: color-mix(in srgb, var(--kd-accent) 62%, #faf8f5);
  background: color-mix(in srgb, var(--kd-accent) 16%, #faf8f5);
  color: var(--kd-accent);
}

.editor-status--pending .editor-status__word {
  color: var(--kd-ink);
}

.editor-status--hidden {
  border-color: color-mix(in srgb, var(--kd-ink) 28%, #faf8f5);
  background: color-mix(in srgb, var(--kd-ink) 8%, #faf8f5);
  color: color-mix(in srgb, var(--kd-ink) 78%, #faf8f5);
}

.editor-status--hidden .editor-status__word {
  color: var(--kd-ink);
}

.editor-status--rejected {
  border-color: color-mix(in srgb, var(--kd-destructive) 48%, #faf8f5);
  background: color-mix(in srgb, var(--kd-destructive) 10%, #faf8f5);
  color: var(--kd-destructive);
}

.editor-status--rejected .editor-status__word {
  color: var(--kd-destructive);
}

.cafe-editor :deep(.admin-form) {
  gap: 20px;
}

.cafe-editor :deep(.admin-form > .admin-panel) {
  padding: 20px;
}

.cafe-editor :deep(.admin-form > .admin-panel:not(.admin-map)) {
  display: flex;
  flex-direction: column;
}

.cafe-editor :deep(.details) {
  margin-top: 20px;
  padding-top: 20px;
  border-top: 1px solid color-mix(in srgb, var(--kd-ink) 14%, transparent);
}

.cafe-editor :deep(.identity__logo) {
  gap: 8px;
}

.cafe-editor :deep(.identity__logo-row) {
  gap: 16px;
  margin-top: 4px;
}

.cafe-editor :deep(.identity__logo-actions) {
  gap: 10px;
}

.cafe-editor :deep(.details__hours) {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.cafe-editor :deep(.details__hours-label),
.cafe-editor :deep(.details__toggle),
.cafe-editor :deep(.details__times),
.cafe-editor :deep(.details__days) {
  margin-top: 0;
  margin-bottom: 0;
}

.cafe-editor :deep(.details__days) {
  gap: 16px;
}

.cafe-editor :deep(.details__day-name) {
  margin-bottom: 8px;
}

.cafe-editor :deep(.details__day-controls) {
  gap: 12px;
}

.cafe-editor :deep(.picker) {
  gap: 16px;
}

.cafe-editor :deep(.picker__copy p) {
  margin-top: 8px;
}

@media (min-width: 768px) {
  .cafe-editor :deep(.admin-form.admin-form) {
    grid-template-columns: minmax(0, 1.15fr) minmax(260px, 0.85fr);
    column-gap: 24px;
    row-gap: 20px;
  }
}

@media (max-width: 520px) {
  .cafe-editor :deep(.details__day-controls:has(input)) {
    grid-template-columns: 1fr 1fr;
  }

  .cafe-editor :deep(.details__day-controls select) {
    grid-column: 1 / -1;
  }
}

.admin-btn--danger:hover:not(:disabled) {
  background: color-mix(in srgb, var(--kd-destructive) 88%, #1c1917);
}
</style>
