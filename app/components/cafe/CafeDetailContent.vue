<template>
  <div
    class="cafe-detail"
    :class="[`cafe-detail--${variant}`, preview && 'cafe-detail--preview']"
    :style="themeStyle"
  >
    <header class="cafe-detail__header">
      <div class="cafe-detail__title-row">
        <div class="cafe-detail__name">
          <h2>{{ cafe.name }}</h2>
          <p
            v-if="priceMarks"
            class="cafe-detail__pesos"
            :aria-label="priceAria"
          >
            <span aria-hidden="true">{{ priceMarks }}</span>
          </p>
        </div>
        <button
          type="button"
          class="cafe-detail__save"
          :aria-pressed="saved"
          :aria-label="saved ? `Remove ${cafe.name} from saved cafes` : `Save ${cafe.name}`"
          @click="onSave"
          :tabindex="preview ? -1 : undefined"
        >
          <Heart :size="18" :stroke-width="1.75" :fill="saved ? 'currentColor' : 'none'" />
        </button>
        <a
          v-if="variant !== 'page'"
          class="cafe-detail__navigate"
          :href="mapsHref"
          :target="mapsOpensInNewTab ? '_blank' : undefined"
          :rel="mapsOpensInNewTab ? 'noopener noreferrer' : undefined"
          aria-label="Navigate to this cafe in Maps"
          @click="onNavigate"
        >
          <span class="cafe-detail__action-face cafe-detail__action-face--primary">
            <Navigation :size="14" :stroke-width="2.25" aria-hidden="true" />
            Navigate to this Cafe
          </span>
        </a>
        <button
          v-if="showClose"
          type="button"
          class="cafe-detail__close"
          aria-label="Close cafe details"
          @click="emit('close')"
        >
          <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
            <path d="M5 5l14 14M19 5 5 19" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" />
          </svg>
        </button>
      </div>
      <div v-if="cafe.badges?.length" class="cafe-detail__badges">
        <CafeBadgeChip
          v-for="badge in cafe.badges"
          :key="badge.id"
          :badge="badge"
        />
      </div>
    </header>

    <div class="cafe-detail__scroll">
      <div class="cafe-detail__lead">
      <div class="cafe-detail__crowd-block">
        <p
          v-if="cafe.busyness"
          class="cafe-detail__crowd"
          :class="`is-${cafe.busyness.level}`"
          :aria-label="`${cafe.busyness.label}, based on ${cafe.busyness.count} recent check-ins`"
        >
          <span class="cafe-detail__meter" aria-hidden="true">
            <span
              v-for="n in meterSeats"
              :key="n"
              class="cafe-detail__seat"
              :class="{ 'is-on': n <= crowdFill }"
              :style="{ '--seat': n }"
            >
              <svg viewBox="0 0 16 20" fill="none">
                <path
                  class="cafe-detail__bean"
                  d="M8 1.4c3.5 0 6.4 3.6 6.4 8.6S11.5 18.6 8 18.6 1.6 15 1.6 10 4.5 1.4 8 1.4Z"
                />
                <path
                  class="cafe-detail__crease"
                  d="M8 3.6c1.15 1.7 1.75 3.8 1.75 6.4S9.15 14.7 8 16.4C6.85 14.7 6.25 12.6 6.25 10S6.85 5.3 8 3.6Z"
                />
              </svg>
            </span>
          </span>
          <span class="cafe-detail__crowd-copy">
            <strong>{{ cafe.busyness.label }}</strong>
            <span>{{ cafe.busyness.count }} check-ins</span>
          </span>
        </p>
        <p
          v-else
          class="cafe-detail__crowd is-empty"
          :aria-label="monthCopy ? 'No check-ins in the last two hours' : undefined"
        >
          <span class="cafe-detail__meter" aria-hidden="true">
            <span v-for="n in meterSeats" :key="n" class="cafe-detail__seat">
              <svg viewBox="0 0 16 20" fill="none">
                <path
                  class="cafe-detail__bean"
                  d="M8 1.4c3.5 0 6.4 3.6 6.4 8.6S11.5 18.6 8 18.6 1.6 15 1.6 10 4.5 1.4 8 1.4Z"
                />
                <path
                  class="cafe-detail__crease"
                  d="M8 3.6c1.15 1.7 1.75 3.8 1.75 6.4S9.15 14.7 8 16.4C6.85 14.7 6.25 12.6 6.25 10S6.85 5.3 8 3.6Z"
                />
              </svg>
            </span>
          </span>
          <span v-if="!monthCopy" class="cafe-detail__crowd-copy">
            <strong>No check-ins</strong>
          </span>
        </p>
        <p v-if="monthCopy" class="cafe-detail__month">{{ monthCopy }}</p>
      </div>

      <p v-if="variant !== 'page' && cafe.reviews.length === 0" class="cafe-detail__prompt">
        Not yet reviewed, add your review?
      </p>

      <p class="cafe-detail__address">{{ cafe.address }}</p>

      <div class="cafe-detail__rating">
        <span class="cafe-detail__score">{{ cafe.ratingLabel }}</span>
        <span class="cafe-detail__stars" :aria-label="`Rating ${cafe.ratingLabel} out of 5`">
          <Star
            v-for="n in 5"
            :key="n"
            :size="12"
            :stroke-width="1.75"
            :fill="n <= cafe.rating ? 'currentColor' : 'none'"
          />
        </span>
        <span class="cafe-detail__rating-label">KapéBean ratings</span>
      </div>

      <div class="cafe-detail__actions">
        <div class="cafe-detail__status">
          <p
            class="cafe-detail__chip"
            :class="cafe.open ? 'is-open' : 'is-closed'"
          >
            {{ cafe.open ? 'Open' : 'Closed' }}
          </p>
          <p class="cafe-detail__hours">{{ cafe.hoursHint }}</p>
        </div>
        <a
          v-if="variant !== 'page' && cafe.phone"
          class="cafe-detail__call"
          :href="`tel:${cafe.phone}`"
          @click="onCall"
        >
          <span class="cafe-detail__action-face cafe-detail__action-face--quiet">
            <Phone :size="16" :stroke-width="2" aria-hidden="true" />
            Call this Cafe
          </span>
        </a>
      </div>

      <ul class="cafe-detail__presses" :aria-label="pressAria">
        <li
          v-for="(row, index) in pressFacts"
          :key="row.kind"
          class="cafe-detail__press"
          :class="{ 'is-soft': row.soft, 'is-no': row.unavailable }"
          :data-stamp="row.stamp"
          :style="{ '--i': index, '--tilt': index % 2 ? '2.4deg' : '-2.2deg' }"
          :aria-label="row.aria"
        >
          <span class="cafe-detail__press-seal" aria-hidden="true">
            <component :is="row.stampIcon" :size="13" :stroke-width="2.4" />
          </span>
          <span class="cafe-detail__press-amenity">
            <component :is="row.icon" :size="15" :stroke-width="2.25" aria-hidden="true" />
            {{ row.noun }}
          </span>
          <span v-if="row.label" class="cafe-detail__press-mark">{{ row.label }}</span>
          <span v-if="row.meta" class="cafe-detail__press-date">{{ row.meta }}</span>
        </li>
      </ul>

      <section
        v-if="vibePresses.length"
        class="cafe-detail__vibe-block"
      >
        <h3 class="cafe-detail__vibe-label">Vibe tags</h3>
        <ul class="cafe-detail__vibes">
          <li
            v-for="(tag, index) in vibePresses"
            :key="tag.id"
            class="cafe-detail__vibe-slot"
          >
            <span
              class="cafe-detail__vibe"
              :style="{ '--tilt': index % 2 ? '1.8deg' : '-1.6deg', ...vibeTagColorStyle(tag.color) }"
            >
              <component :is="tag.icon" :size="13" :stroke-width="2.25" aria-hidden="true" />
              {{ tag.label }}
            </span>
          </li>
        </ul>
      </section>

      <div v-if="variant === 'page'" class="cafe-detail__page-actions">
        <a
          class="cafe-detail__navigate"
          :href="mapsHref"
          :target="mapsOpensInNewTab ? '_blank' : undefined"
          :rel="mapsOpensInNewTab ? 'noopener noreferrer' : undefined"
          aria-label="Navigate to this cafe in Maps"
          @click="onNavigate"
        >
          <span class="cafe-detail__action-face cafe-detail__action-face--primary">
            <Navigation :size="16" :stroke-width="2.25" aria-hidden="true" />
            Navigate to this Cafe
          </span>
        </a>
        <a
          v-if="cafe.phone"
          class="cafe-detail__call"
          :href="`tel:${cafe.phone}`"
          @click="onCall"
        >
          <span class="cafe-detail__action-face cafe-detail__action-face--quiet">
            <Phone :size="16" :stroke-width="2" aria-hidden="true" />
            Call this Cafe
          </span>
        </a>
      </div>
      </div>

      <CafeStampCardSection :cafe-id="cafe.id" :cafe-name="cafe.name" :variant="variant" :preview="preview" />

      <div v-if="cafe.poster" class="cafe-detail__poster">
        <button
          type="button"
          class="cafe-detail__poster-btn"
          :aria-label="`View ${cafe.name} poster`"
          @click="openPoster"
        >
          <img :src="cafe.poster" :alt="`${cafe.name} poster`" width="720" height="420" />
        </button>
      </div>

      <div class="cafe-detail__gallery">
        <button
          v-if="!heroIsMark"
          type="button"
          class="cafe-detail__hero"
          :aria-label="`View ${cafe.name} photos`"
          @click="openGallery"
        >
          <img
            :src="heroSrc"
            :alt="`${cafe.name} interior`"
            @error="onHeroError"
          />
        </button>
        <div v-else class="cafe-detail__hero is-mark">
          <img
            :src="heroSrc"
            alt=""
            @error="onHeroError"
          />
        </div>
        <button
          v-if="!heroIsMark"
          type="button"
          class="cafe-detail__report"
          @click="reportTarget('shop_photo')"
        >
          Report this photo
        </button>
        <div
          v-if="photos.length > 1"
          ref="thumbsRef"
          class="cafe-detail__thumbs"
          role="group"
          aria-label="Cafe photos"
        >
          <button
            v-for="(photo, index) in photos"
            :key="`${photo}-${index}`"
            type="button"
            class="cafe-detail__thumb"
            :class="{
              'is-broken': broken[`t${index}`],
              'is-active': index === activePhoto,
            }"
            :aria-label="`Show photo ${index + 1} of ${photos.length}`"
            :aria-current="index === activePhoto ? 'true' : undefined"
            @click="selectPhoto(index)"
          >
            <img
              :src="photo"
              alt=""
              @error="broken[`t${index}`] = true"
            />
          </button>
        </div>
      </div>

      <section v-if="cafe.wifiInsight" class="cafe-detail__insight" :aria-label="cafe.wifiInsight.title">
        <Wifi :size="24" :stroke-width="2" aria-hidden="true" />
        <div>
          <h3>
            <span class="cafe-detail__said">
              {{ cafe.wifiInsight.count }} of our KapéBeans said
            </span>
            {{ cafe.wifiInsight.title }}
          </h3>
          <p>{{ cafe.wifiInsight.body }}</p>
        </div>
      </section>

      <section v-if="cafe.plugInsight" class="cafe-detail__insight" :aria-label="cafe.plugInsight.title">
        <Plug :size="24" :stroke-width="2" aria-hidden="true" />
        <div>
          <h3>
            <span class="cafe-detail__said">
              {{ cafe.plugInsight.count }} of our KapéBeans said
            </span>
            {{ cafe.plugInsight.title }}
          </h3>
          <p>{{ cafe.plugInsight.body }}</p>
        </div>
      </section>

      <section v-if="cafe.matchaInsight" class="cafe-detail__insight" :aria-label="cafe.matchaInsight.title">
        <Leaf :size="24" :stroke-width="2" aria-hidden="true" />
        <div>
          <h3>
            <span class="cafe-detail__said">
              {{ cafe.matchaInsight.count }} of our KapéBeans said
            </span>
            {{ cafe.matchaInsight.title }}
          </h3>
          <p>{{ cafe.matchaInsight.body }}</p>
        </div>
      </section>

      <div class="cafe-detail__review-block">
        <button
          type="button"
          class="cafe-detail__leave"
          @click="onCheckin"
        >
          I’m working here
        </button>
        <button
          type="button"
          class="cafe-detail__leave cafe-detail__leave--quiet"
          @click="onReview"
        >
          Leave a review
        </button>
      </div>

      <div v-if="!preview" class="cafe-detail__map">
        <ClientOnly>
          <CafePinMap
            :lat="cafe.lat"
            :lng="cafe.lng"
            :name="cafe.name"
            :address="cafe.address"
            :maps-href="mapsHref"
          />
          <template #fallback>
            <div class="cafe-detail__map-slot" aria-hidden="true" />
          </template>
        </ClientOnly>
      </div>

      <p v-if="reportNotice" class="cafe-detail__prompt" role="status">{{ reportNotice }}</p>
      <section class="cafe-detail__reviews" aria-label="KapéBean reviews">
        <h3>Reviews by our KapéBeans</h3>

        <div v-if="cafe.reviews.length === 0" class="cafe-detail__empty">
          <Coffee :size="24" :stroke-width="2" aria-hidden="true" />
          <p>Ready to be the first?</p>
        </div>

        <article
          v-for="review in cafe.reviews"
          :key="review.id"
          class="cafe-review"
        >
          <header class="cafe-review__meta">
            <span class="cafe-review__avatar" aria-hidden="true">
              {{ review.name.charAt(0) }}
            </span>
            <p class="cafe-review__name">{{ review.name }}</p>
            <span
              v-if="review.wifiVotes"
              class="cafe-review__vote"
              :aria-label="`${review.wifiVotes} WiFi ${review.wifiVotes === 1 ? 'vote' : 'votes'}`"
            >
              +{{ review.wifiVotes }}
              <Wifi :size="10" :stroke-width="2.5" aria-hidden="true" />
            </span>
            <span
              v-if="review.outletVotes"
              class="cafe-review__vote"
              :aria-label="`${review.outletVotes} outlet ${review.outletVotes === 1 ? 'vote' : 'votes'}`"
            >
              +{{ review.outletVotes }}
              <Plug :size="10" :stroke-width="2.5" aria-hidden="true" />
            </span>
          </header>
          <p>{{ review.quote }}</p>
          <button
            v-if="canReportReview(review.id)"
            type="button"
            class="cafe-detail__report"
            @click="reportTarget('review', review.id)"
          >
            Report review
          </button>
        </article>
      </section>

      <CafeOwnerCard
        v-if="shopId"
        :shop-id="shopId"
        :cafe-name="cafe.name"
      />
    </div>

    <Teleport to="body">
      <dialog
        :id="galleryId"
        ref="galleryRef"
        class="cafe-gallery"
        :aria-labelledby="galleryTitleId"
        @close="onGalleryClose"
        @click="onGalleryBackdrop"
        @keydown="onGalleryKeydown"
      >
        <h3 :id="galleryTitleId" class="sr-only">{{ galleryAlt }}</h3>
        <div
          ref="galleryStageRef"
          class="cafe-gallery__stage"
          :class="{
            'is-zoomed': galleryScale > 1.02,
            'is-busy': galleryZoomBusy,
          }"
          @pointerdown="onGalleryPointerDown"
          @pointermove="onGalleryPointerMove"
          @pointerup="onGalleryPointerUp"
          @pointercancel="onGalleryPointerCancel"
          @touchstart="onGalleryTouchStart"
          @touchmove.prevent="onGalleryTouchMove"
          @touchend="onGalleryTouchEnd"
          @touchcancel="onGalleryTouchEnd"
          @wheel.prevent="onGalleryWheel"
        >
          <div
            class="cafe-gallery__frame"
            :class="{ 'is-busy': galleryZoomBusy }"
            :style="galleryZoomStyle"
          >
            <img
              :key="gallerySrc"
              class="cafe-gallery__image"
              :src="gallerySrc"
              :alt="galleryAlt"
              draggable="false"
            />
          </div>
        </div>
        <p v-if="galleryCanStep" class="cafe-gallery__count">
          {{ activePhoto + 1 }} of {{ photos.length }}
        </p>
        <button
          v-if="galleryCanStep"
          type="button"
          class="cafe-gallery__nav cafe-gallery__nav--prev"
          aria-label="Previous photo"
          @click.stop="stepGallery(-1)"
        >
          <ChevronLeft :size="22" :stroke-width="2.25" aria-hidden="true" />
        </button>
        <button
          v-if="galleryCanStep"
          type="button"
          class="cafe-gallery__nav cafe-gallery__nav--next"
          aria-label="Next photo"
          @click.stop="stepGallery(1)"
        >
          <ChevronRight :size="22" :stroke-width="2.25" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="cafe-gallery__close"
          aria-label="Close photo"
          @click.stop="closeGallery"
        >
          <X :size="22" :stroke-width="2.25" aria-hidden="true" />
        </button>
      </dialog>
    </Teleport>
  </div>
</template>

<script lang="ts" setup>
import { Capacitor } from '@capacitor/core'
import { Armchair, BadgeAlert, BadgeCheck, ChevronLeft, ChevronRight, CircleHelp, Coffee, Heart, Leaf, MessageCircle, Navigation, Phone, Plug, Split, Star, Unplug, Users, Wallet, Wifi, WifiOff, X } from 'lucide-vue-next'
import { cafePricePesoMarks, cafePriceTierLabel } from '~/utils/cafe-price-marks'
import {
  vibeTagColorStyle,
  vibeTagLucideComponent,
} from '~/utils/admin-vibe-tags'
import CafeBadgeChip from '~/components/cafe/CafeBadgeChip.vue'
import CafeOwnerCard from '~/components/cafe/CafeOwnerCard.vue'
import CafeStampCardSection from '~/components/loyalty/CafeStampCardSection.vue'
import CafePinMap from '~/components/map/CafePinMap.client.vue'
import type { Cafe } from '~/types/cafe'
import { cafeThemeStyle } from '~/utils/cafe-theme'
import { isKapedokoMark, KAPEDOKO_BEAN_PIN_SRC } from '~/utils/logo'
import {
  directionsUrl,
  mapsAppForClient,
  mapsLinkOpensInNewTab,
  type MapsAppKind,
} from '~/utils/maps'
import {
  amenityAriaLabel,
  amenityFactMeta,
  amenityPressLabel,
  amenitySoft,
  amenityStampKind,
  type AmenityStampKind,
} from '~/utils/amenity-status'
import { currentTrafficSurface, type ShopTrafficKind } from '~/utils/shop-traffic'
import { fetchOwnShopReview, isShopId } from '~/utils/approved-shops'
import { BUSYNESS_METER_SEATS, busynessMeterFill, monthCheckInCopy } from '~/utils/cafe-review'
import { seatingDateLabel, seatingPressLabel } from '~/utils/cafe-seating'

const props = withDefaults(
  defineProps<{
    cafe: Cafe
    variant?: 'sheet' | 'page'
    showClose?: boolean
    preview?: boolean
  }>(),
  { variant: 'sheet', showClose: false, preview: false },
)

const emit = defineEmits<{
  review: []
  checkin: []
  close: []
}>()

const favorites = useFavorites()
const { marks } = useCafePriceMarks()
const { currentUserId, goToLogin, user } = useAuth()
const { record } = useShopTrafficCapture()
const supabase = useSupabaseClient()
const route = useRoute()
const broken = ref<Record<string, boolean>>({})
const activePhoto = ref(0)
const thumbsRef = ref<HTMLElement | null>(null)
const galleryRef = ref<HTMLDialogElement | null>(null)
const galleryStageRef = ref<HTMLElement | null>(null)
const galleryMode = ref<'photos' | 'poster'>('photos')
const galleryScale = ref(1)
const galleryZoomX = ref(0)
const galleryZoomY = ref(0)
const galleryZoomBusy = ref(false)
const galleryId = useId()
const galleryTitleId = `${galleryId}-title`
const GALLERY_MIN_SCALE = 1
const GALLERY_MAX_SCALE = 4
const GALLERY_TAP_SCALE = 2.5
const galleryPointers = new Map<number, { x: number; y: number }>()
let gallerySwipeX: number | null = null
let galleryPinch: {
  startDist: number
  startScale: number
  localX: number
  localY: number
} | null = null
let galleryPan: { startX: number; startY: number; originX: number; originY: number } | null = null
let galleryLastTap: { t: number; x: number; y: number } | null = null
let galleryPinched = false
let galleryMoved = false
const reportNotice = ref('')
const ownReviewId = ref<string | null>(null)
const ownReviewChecked = ref(false)
let ownReviewRequest = 0
const saved = computed(() => props.preview ? false : favorites.isSaved(props.cafe.id))
const preview = computed(() => props.preview)
const themeStyle = computed(() => cafeThemeStyle(
  props.cafe.themeButtonHex,
  props.cafe.themeTextHex,
  props.cafe.themeBackgroundHex,
))
const monthCopy = computed(() => monthCheckInCopy(props.cafe.checkIns30d))
const meterSeats = BUSYNESS_METER_SEATS
const crowdFill = computed(() => busynessMeterFill(props.cafe.busyness?.level))
const priceMarks = computed(() => cafePricePesoMarks(props.cafe.menuPricePhp, marks.value))
const priceAria = computed(() => cafePriceTierLabel(props.cafe.menuPricePhp, marks.value) ?? undefined)

const refreshOwnReview = async () => {
  const request = ++ownReviewRequest
  const shopId = props.cafe.id
  ownReviewChecked.value = false
  ownReviewId.value = null
  const userId = user.value?.id ?? await currentUserId()
  if (request !== ownReviewRequest) return
  if (!userId) {
    ownReviewChecked.value = true
    return
  }
  try {
    const row = await fetchOwnShopReview(supabase, shopId, userId)
    if (request !== ownReviewRequest) return
    ownReviewId.value = row?.id ?? null
  } catch {
    if (request !== ownReviewRequest) return
    ownReviewId.value = null
  } finally {
    if (request === ownReviewRequest) ownReviewChecked.value = true
  }
}

const shopId = computed(() => (isShopId(props.cafe.id) ? props.cafe.id : ''))

watch(
  () => [props.cafe.id, user.value?.id ?? '', props.preview] as const,
  () => {
    if (props.preview) {
      ownReviewChecked.value = true
      ownReviewId.value = null
      return
    }
    void refreshOwnReview()
  },
  { immediate: true },
)

const canReportReview = (reviewId: string) => ownReviewChecked.value && ownReviewId.value !== reviewId

const onSave = () => {
  if (props.preview) return
  void favorites.toggle(props.cafe.id)
}

const trackAction = (type: Extract<ShopTrafficKind, 'navigate' | 'call' | 'photo_view' | 'poster_view'>) => {
  if (props.preview) return
  record(props.cafe.id, type, currentTrafficSurface())
}

const onNavigate = (event?: Event) => {
  if (props.preview) {
    event?.preventDefault()
    return
  }
  trackAction('navigate')
}
const onCall = (event?: Event) => {
  if (props.preview) {
    event?.preventDefault()
    return
  }
  trackAction('call')
}
const onCheckin = () => {
  if (props.preview) return
  emit('checkin')
}
const onReview = () => {
  if (props.preview) return
  emit('review')
}

const reportTarget = async (target: 'review' | 'shop_photo', reviewId?: string) => {
  reportNotice.value = ''
  const userId = await currentUserId()
  if (!userId) {
    await goToLogin(route.fullPath)
    return
  }
  if (target === 'review' && reviewId) {
    try {
      const row = await fetchOwnShopReview(supabase, props.cafe.id, userId)
      ownReviewId.value = row?.id ?? null
      ownReviewChecked.value = true
      if (row?.id === reviewId) {
        reportNotice.value = 'You cannot report your own review.'
        return
      }
    } catch {
      reportNotice.value = 'Could not send that report. Try again.'
      return
    }
  }
  const { error } = await supabase.rpc('report_content', {
    p_target_type: target,
    p_review_id: reviewId ?? null,
    p_shop_id: props.cafe.id,
    p_reason: target === 'review' ? 'Reported from cafe detail' : 'Reported photo',
  })
  const deniedOwn = typeof error?.message === 'string' && /own review/i.test(error.message)
  reportNotice.value = error
    ? (deniedOwn ? 'You cannot report your own review.' : 'Could not send that report. Try again.')
    : 'Reported. It stays hidden from the public list while an admin checks it.'
}

const photos = computed(() => {
  const list = props.cafe.photos.length ? [...props.cafe.photos] : [props.cafe.image]
  return [...new Set(list)]
})

const heroPhoto = computed(() => photos.value[activePhoto.value] ?? photos.value[0])
const heroIsMark = computed(() => Boolean(broken.value.hero) || isKapedokoMark(heroPhoto.value))
const heroSrc = computed(() => (heroIsMark.value ? KAPEDOKO_BEAN_PIN_SRC : heroPhoto.value))

const onHeroError = () => {
  if (heroPhoto.value === KAPEDOKO_BEAN_PIN_SRC) return
  if (!isKapedokoMark(heroPhoto.value)) broken.value.hero = true
}

const stampIcon = (kind: AmenityStampKind) => {
  if (kind === 'team' || kind === 'owner') return BadgeCheck
  if (kind === 'community') return Users
  if (kind === 'reported') return MessageCircle
  if (kind === 'recheck') return BadgeAlert
  if (kind === 'mixed') return Split
  return CircleHelp
}

const amenityFacts = computed(() => {
  const rows = [
    { kind: 'wifi' as const, noun: 'WiFi', status: props.cafe.work.wifiStatus },
    { kind: 'outlets' as const, noun: 'Outlets', status: props.cafe.work.outletsStatus },
  ]
  return rows.map((row) => {
    const stamp = amenityStampKind(row.status)
    return {
      ...row,
      icon: row.kind === 'wifi'
        ? (row.status.availability === 'unavailable' ? WifiOff : Wifi)
        : (row.status.availability === 'unavailable' ? Unplug : Plug),
      stamp,
      stampIcon: stampIcon(stamp),
      label: amenityPressLabel(row.kind, row.status),
      meta: amenityFactMeta(row.status),
      aria: amenityAriaLabel(row.kind, row.status),
      soft: amenitySoft(row.status),
      unavailable: row.status.availability === 'unavailable',
    }
  })
})

const pressFacts = computed(() => {
  const pay = paymentCard(props.cafe.payment)
  const payments = pay
    ? [{
        kind: 'pay' as const,
        noun: 'Pay',
        icon: Wallet,
        stamp: pay.stamp,
        stampIcon: pay.stamp === 'unknown' ? CircleHelp : BadgeCheck,
        label: pay.label,
        meta: paymentDateLabel(props.cafe.payment),
        aria: pay.aria,
        soft: pay.stamp === 'unknown',
        unavailable: pay.unavailable,
      }]
    : []
  const seatingLabel = seatingPressLabel(props.cafe.seating)
  const seating = seatingLabel && props.cafe.seating
    ? [{
        kind: 'seating' as const,
        noun: 'Seats',
        icon: Armchair,
        stamp: props.cafe.seating.source,
        stampIcon: BadgeCheck,
        label: seatingLabel,
        meta: seatingDateLabel(props.cafe.seating) ?? 'Verified',
        aria: `Seats, ${seatingLabel}`,
        soft: false,
        unavailable: false,
      }]
    : []
  return [...amenityFacts.value, ...seating, ...payments]
})

const pressAria = computed(() => 'WiFi, outlets, seating, and payments')

const vibePresses = computed(() =>
  (props.cafe.vibeTags ?? []).map((tag) => ({
    id: tag.id,
    label: tag.label,
    color: tag.color,
    icon: vibeTagLucideComponent(tag.lucideIcon),
  })),
)

const mapsKind = shallowRef<MapsAppKind>('google')
const mapsPlatform = shallowRef('web')
const syncMapsApp = () => {
  mapsPlatform.value = Capacitor.getPlatform()
  mapsKind.value = mapsAppForClient({
    platform: mapsPlatform.value,
    userAgent: import.meta.client ? navigator.userAgent : '',
  })
}
if (import.meta.client) syncMapsApp()
onMounted(syncMapsApp)
const mapsHref = computed(() => directionsUrl(props.cafe.lat, props.cafe.lng, mapsKind.value))
const mapsOpensInNewTab = computed(() => mapsLinkOpensInNewTab(mapsKind.value, mapsPlatform.value))

watch(
  () => props.cafe.id,
  () => {
    broken.value = {}
    activePhoto.value = 0
    closeGallery()
  },
)

watch(activePhoto, async (index) => {
  await nextTick()
  const scroller = thumbsRef.value
  const thumb = scroller?.children[index]
  if (!(scroller instanceof HTMLElement) || !(thumb instanceof HTMLElement)) return
  const left = thumb.offsetLeft - (scroller.clientWidth - thumb.offsetWidth) / 2
  scroller.scrollTo({ left: Math.max(0, left), behavior: 'smooth' })
})

const galleryCanStep = computed(() => galleryMode.value === 'photos' && photos.value.length > 1)
const gallerySrc = computed(() => (
  galleryMode.value === 'poster'
    ? (props.cafe.poster ?? '')
    : (photos.value[activePhoto.value] ?? heroSrc.value)
))
const galleryAlt = computed(() => (
  galleryMode.value === 'poster'
    ? `${props.cafe.name} poster`
    : `${props.cafe.name} photo ${activePhoto.value + 1}`
))
const galleryZoomStyle = computed(() => ({
  transform: `translate3d(${galleryZoomX.value}px, ${galleryZoomY.value}px, 0) scale(${galleryScale.value})`,
}))

const clampGallery = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

const galleryPointDistance = (
  a: { x: number; y: number },
  b: { x: number; y: number },
) => Math.hypot(a.x - b.x, a.y - b.y)

const galleryPointMid = (
  a: { x: number; y: number },
  b: { x: number; y: number },
) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

const resetGalleryZoom = () => {
  galleryScale.value = 1
  galleryZoomX.value = 0
  galleryZoomY.value = 0
  galleryZoomBusy.value = false
  galleryPinch = null
  galleryPan = null
  gallerySwipeX = null
  galleryPointers.clear()
}

const clampGalleryPan = () => {
  const stage = galleryStageRef.value
  const frame = stage?.firstElementChild
  if (!(stage instanceof HTMLElement) || !(frame instanceof HTMLElement)) return
  const scale = galleryScale.value
  if (scale <= 1.001) {
    galleryZoomX.value = 0
    galleryZoomY.value = 0
    return
  }
  const extraX = Math.max(0, (frame.offsetWidth * scale - stage.clientWidth) / 2)
  const extraY = Math.max(0, (frame.offsetHeight * scale - stage.clientHeight) / 2)
  galleryZoomX.value = clampGallery(galleryZoomX.value, -extraX, extraX)
  galleryZoomY.value = clampGallery(galleryZoomY.value, -extraY, extraY)
}

const zoomGalleryAt = (clientX: number, clientY: number, nextScale: number) => {
  const stage = galleryStageRef.value
  if (!stage) return
  const rect = stage.getBoundingClientRect()
  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  const prev = Math.max(galleryScale.value, 0.01)
  const scale = clampGallery(nextScale, GALLERY_MIN_SCALE, GALLERY_MAX_SCALE)
  if (scale <= 1.001) {
    galleryScale.value = 1
    galleryZoomX.value = 0
    galleryZoomY.value = 0
    return
  }
  const localX = (clientX - cx - galleryZoomX.value) / prev
  const localY = (clientY - cy - galleryZoomY.value) / prev
  galleryScale.value = scale
  galleryZoomX.value = clientX - cx - localX * scale
  galleryZoomY.value = clientY - cy - localY * scale
  clampGalleryPan()
}

const captureGalleryPointer = (event: PointerEvent) => {
  const node = event.currentTarget
  if (!(node instanceof HTMLElement) || node.hasPointerCapture(event.pointerId)) return
  try {
    node.setPointerCapture(event.pointerId)
  } catch {
    /* already released */
  }
}

const selectPhoto = (index: number) => {
  activePhoto.value = index
  broken.value.hero = Boolean(broken.value[`t${index}`])
  trackAction('photo_view')
}

const showGallery = () => {
  resetGalleryZoom()
  void nextTick(() => galleryRef.value?.showModal())
}

const openGallery = () => {
  if (heroIsMark.value) return
  galleryMode.value = 'photos'
  trackAction('photo_view')
  showGallery()
}

const openPoster = () => {
  if (!props.cafe.poster) return
  galleryMode.value = 'poster'
  trackAction('poster_view')
  showGallery()
}

const closeGallery = () => {
  resetGalleryZoom()
  if (galleryRef.value?.open) galleryRef.value.close()
}

const onGalleryClose = () => {
  resetGalleryZoom()
}

const onGalleryBackdrop = (event: MouseEvent) => {
  if (event.target === galleryRef.value) closeGallery()
}

const stepGallery = (delta: number) => {
  if (!galleryCanStep.value) return
  const total = photos.value.length
  const next = (activePhoto.value + delta + total) % total
  resetGalleryZoom()
  selectPhoto(next)
}

const onGalleryKeydown = (event: KeyboardEvent) => {
  if (event.key === 'ArrowRight') {
    event.preventDefault()
    stepGallery(1)
  }
  if (event.key === 'ArrowLeft') {
    event.preventDefault()
    stepGallery(-1)
  }
}

type GalleryPoint = { x: number; y: number }

const galleryTouchPoint = (touch: Touch): GalleryPoint => ({ x: touch.clientX, y: touch.clientY })

const startGalleryPinch = (a: GalleryPoint, b: GalleryPoint) => {
  const stage = galleryStageRef.value
  if (!stage) return
  galleryPinched = true
  gallerySwipeX = null
  galleryPan = null
  galleryZoomBusy.value = true
  const mid = galleryPointMid(a, b)
  const rect = stage.getBoundingClientRect()
  const scale = Math.max(galleryScale.value, 0.01)
  galleryPinch = {
    startDist: Math.max(1, galleryPointDistance(a, b)),
    startScale: scale,
    localX: (mid.x - (rect.left + rect.width / 2) - galleryZoomX.value) / scale,
    localY: (mid.y - (rect.top + rect.height / 2) - galleryZoomY.value) / scale,
  }
}

const moveGalleryPinch = (a: GalleryPoint, b: GalleryPoint) => {
  const stage = galleryStageRef.value
  if (!stage || !galleryPinch) return
  const mid = galleryPointMid(a, b)
  const rect = stage.getBoundingClientRect()
  const scale = clampGallery(
    galleryPinch.startScale * (galleryPointDistance(a, b) / galleryPinch.startDist),
    GALLERY_MIN_SCALE,
    GALLERY_MAX_SCALE,
  )
  galleryScale.value = scale
  galleryZoomX.value = mid.x - (rect.left + rect.width / 2) - galleryPinch.localX * scale
  galleryZoomY.value = mid.y - (rect.top + rect.height / 2) - galleryPinch.localY * scale
  clampGalleryPan()
  galleryMoved = true
}

const startGalleryPan = (point: GalleryPoint) => {
  galleryPan = {
    startX: point.x,
    startY: point.y,
    originX: galleryZoomX.value,
    originY: galleryZoomY.value,
  }
  gallerySwipeX = null
  galleryZoomBusy.value = true
}

const moveGalleryPan = (point: GalleryPoint) => {
  if (!galleryPan) return
  galleryZoomX.value = galleryPan.originX + (point.x - galleryPan.startX)
  galleryZoomY.value = galleryPan.originY + (point.y - galleryPan.startY)
  clampGalleryPan()
  galleryMoved = true
}

const startGalleryOneFinger = (point: GalleryPoint) => {
  galleryZoomBusy.value = true
  galleryMoved = false
  galleryPinched = false
  galleryPinch = null
  if (galleryScale.value > 1.02) startGalleryPan(point)
  else {
    galleryPan = null
    gallerySwipeX = point.x
  }
}

const endGalleryGesture = (point: GalleryPoint) => {
  galleryPinch = null
  galleryPan = null
  galleryZoomBusy.value = false
  if (galleryScale.value < 1.05) {
    galleryScale.value = 1
    galleryZoomX.value = 0
    galleryZoomY.value = 0
  }

  const swipeStart = gallerySwipeX
  gallerySwipeX = null

  if (galleryPinched) {
    galleryPinched = false
    galleryLastTap = null
    galleryMoved = false
    return
  }

  const now = performance.now()
  const tap = galleryLastTap
  const tapDist = tap ? Math.hypot(point.x - tap.x, point.y - tap.y) : Number.POSITIVE_INFINITY
  const isTap = !galleryMoved || (swipeStart != null && Math.abs(point.x - swipeStart) < 12)
  galleryMoved = false

  if (isTap && tap && now - tap.t < 300 && tapDist < 28) {
    galleryLastTap = null
    if (galleryScale.value > 1.05) {
      galleryScale.value = 1
      galleryZoomX.value = 0
      galleryZoomY.value = 0
    } else {
      zoomGalleryAt(point.x, point.y, GALLERY_TAP_SCALE)
    }
    return
  }
  if (isTap) galleryLastTap = { t: now, x: point.x, y: point.y }

  if (swipeStart != null && galleryScale.value <= 1.02) {
    const delta = point.x - swipeStart
    if (delta > 48) stepGallery(-1)
    else if (delta < -48) stepGallery(1)
  }
}

const onGalleryPointerDown = (event: PointerEvent) => {
  if (event.pointerType === 'touch') return
  if (event.pointerType === 'mouse' && event.button !== 0) return
  captureGalleryPointer(event)
  galleryPointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  if (galleryPointers.size >= 2) {
    const [a, b] = [...galleryPointers.values()]
    startGalleryPinch(a, b)
    return
  }
  startGalleryOneFinger({ x: event.clientX, y: event.clientY })
}

const onGalleryPointerMove = (event: PointerEvent) => {
  if (event.pointerType === 'touch') return
  if (!galleryPointers.has(event.pointerId)) return
  galleryPointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  if (galleryPinch && galleryPointers.size >= 2) {
    const [a, b] = [...galleryPointers.values()]
    moveGalleryPinch(a, b)
    return
  }
  moveGalleryPan({ x: event.clientX, y: event.clientY })
}

const onGalleryPointerUp = (event: PointerEvent) => {
  if (event.pointerType === 'touch') return
  galleryPointers.delete(event.pointerId)
  if (galleryPointers.size === 1 && galleryScale.value > 1.02) {
    startGalleryPan([...galleryPointers.values()][0])
    return
  }
  if (galleryPointers.size > 0) return
  endGalleryGesture({ x: event.clientX, y: event.clientY })
}

const onGalleryPointerCancel = (event: PointerEvent) => {
  if (event.pointerType === 'touch') return
  galleryPointers.delete(event.pointerId)
  galleryPinch = null
  galleryPan = null
  gallerySwipeX = null
  galleryPinched = false
  galleryMoved = false
  galleryZoomBusy.value = false
}

const onGalleryTouchStart = (event: TouchEvent) => {
  if (event.touches.length >= 2) {
    event.preventDefault()
    startGalleryPinch(galleryTouchPoint(event.touches[0]), galleryTouchPoint(event.touches[1]))
    return
  }
  if (event.touches.length === 1) startGalleryOneFinger(galleryTouchPoint(event.touches[0]))
}

const onGalleryTouchMove = (event: TouchEvent) => {
  if (event.touches.length >= 2) {
    if (!galleryPinch) {
      startGalleryPinch(galleryTouchPoint(event.touches[0]), galleryTouchPoint(event.touches[1]))
    }
    moveGalleryPinch(galleryTouchPoint(event.touches[0]), galleryTouchPoint(event.touches[1]))
    return
  }
  if (event.touches.length === 1) moveGalleryPan(galleryTouchPoint(event.touches[0]))
}

const onGalleryTouchEnd = (event: TouchEvent) => {
  galleryPinch = null
  if (event.touches.length >= 2) {
    startGalleryPinch(galleryTouchPoint(event.touches[0]), galleryTouchPoint(event.touches[1]))
    return
  }
  if (event.touches.length === 1) {
    startGalleryPan(galleryTouchPoint(event.touches[0]))
    return
  }
  const last = event.changedTouches[0]
  endGalleryGesture(last ? galleryTouchPoint(last) : { x: 0, y: 0 })
}

const onGalleryWheel = (event: WheelEvent) => {
  zoomGalleryAt(event.clientX, event.clientY, galleryScale.value * (event.deltaY > 0 ? 0.9 : 1.12))
}
</script>

<style scoped>
.cafe-detail {
  --cafe-button: var(--kd-accent);
  --cafe-text: var(--kd-ink);
  --cafe-on-button: var(--kd-ink);
  --cafe-background: #ffffff;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--cafe-background);
  color: var(--cafe-text);
  padding: 8px 0 0;
  font-family: 'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  transition: color 180ms ease, background-color 180ms ease;
}

.cafe-detail--sheet {
  flex: 1 1 auto;
  overflow: hidden;
}

.cafe-detail--page {
  display: block;
  width: auto;
  max-width: 100%;
  height: auto;
  min-height: 100%;
  overflow-x: clip;
  padding-top: 0;
  --cafe-background: #f2f2f2;
  background: var(--cafe-background);
}

.cafe-detail--preview {
  pointer-events: none;
  user-select: none;
}

.cafe-detail--page .cafe-detail__header {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: auto;
  max-width: 100%;
  padding: 4px 20px 0;
  background: var(--cafe-background);
}

.cafe-detail--page .cafe-detail__header > *,
.cafe-detail--page .cafe-detail__lead > :not(.cafe-detail__presses) {
  min-width: 0;
  max-width: 100%;
}

.cafe-detail--page .cafe-detail__lead {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  padding: 0 20px;
  background: var(--cafe-background);
}

.cafe-detail--page .cafe-detail__address { order: 1; }
.cafe-detail--page .cafe-detail__actions { order: 2; }
.cafe-detail--page .cafe-detail__presses { order: 3; }
.cafe-detail--page .cafe-detail__vibe-block { order: 4; }
.cafe-detail--page .cafe-detail__crowd-block { order: 5; }
.cafe-detail--page .cafe-detail__rating { order: 6; }
.cafe-detail--page .cafe-detail__page-actions { order: 7; }

.cafe-detail--page .cafe-detail__title-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 44px;
  align-items: center;
  gap: 12px;
}

.cafe-detail--page .cafe-detail__header h2 {
  font-size: 1.6rem;
}

.cafe-detail--page .cafe-detail__pesos {
  font-size: 1.05rem;
}

.cafe-detail--page .cafe-detail__address,
.cafe-detail--page .cafe-detail__hours,
.cafe-detail--page .cafe-detail__prompt {
  white-space: normal;
  overflow-wrap: anywhere;
}

.cafe-detail--page .cafe-detail__address {
  margin-top: 8px;
  font-size: 0.7875rem;
  line-height: 1.4;
}

.cafe-detail--page .cafe-detail__actions {
  margin-top: 14px;
}

.cafe-detail__page-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 16px;
}

.cafe-detail__page-actions .cafe-detail__navigate,
.cafe-detail__page-actions .cafe-detail__call {
  display: flex;
  width: 100%;
}

.cafe-detail__page-actions .cafe-detail__action-face {
  width: 100%;
}

.cafe-detail__header {
  flex-shrink: 0;
  padding: 16px 20px 12px;
  background: var(--cafe-background);
}

.cafe-detail--page .cafe-detail__header {
  padding-top: 8px;
}

.cafe-detail__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}

.cafe-detail__badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.cafe-detail--sheet .cafe-detail__header {
  border-bottom: 1px solid color-mix(in srgb, var(--kd-ink) 12%, transparent);
}

.cafe-detail--sheet .cafe-detail__lead {
  padding-top: 14px;
}

.cafe-detail--sheet .cafe-detail__crowd-block {
  margin-top: 0;
}

.cafe-detail--sheet .cafe-detail__title-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-areas:
    'name name'
    'save nav';
  align-items: center;
  column-gap: 12px;
  row-gap: 10px;
}

.cafe-detail--sheet .cafe-detail__title-row:has(.cafe-detail__close) {
  grid-template-columns: auto minmax(0, 1fr) 44px;
  grid-template-areas:
    'name name close'
    'save nav .';
}

.cafe-detail--sheet .cafe-detail__title-row .cafe-detail__name {
  grid-area: name;
}

.cafe-detail--sheet .cafe-detail__title-row .cafe-detail__save {
  grid-area: save;
}

.cafe-detail--sheet .cafe-detail__title-row .cafe-detail__navigate {
  grid-area: nav;
  justify-self: start;
  min-width: 0;
  max-width: 100%;
}

.cafe-detail--sheet .cafe-detail__title-row .cafe-detail__close {
  grid-area: close;
  justify-self: end;
}

.cafe-detail__name {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px 10px;
  min-width: 0;
}

.cafe-detail__header h2 {
  margin: 0;
  min-width: 0;
  flex: 0 1 auto;
  color: var(--cafe-text);
  font-size: 1.325rem;
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.03em;
  overflow-wrap: anywhere;
  transition: color 180ms ease;
}

.cafe-detail__pesos {
  margin: 0;
  flex: 0 0 auto;
  color: var(--kd-primary);
  font-family: 'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  font-size: 0.95rem;
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.08em;
}

.cafe-detail__save {
  display: grid;
  place-items: center;
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: var(--cafe-background);
  color: var(--cafe-button);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.cafe-detail__save[aria-pressed='true'] {
  border-color: var(--cafe-button);
  background: var(--cafe-button);
  color: var(--cafe-on-button);
}

.cafe-detail__close {
  display: grid;
  place-items: center;
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: var(--cafe-background);
  color: var(--cafe-text);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.cafe-detail__save:focus-visible,
.cafe-detail__close:focus-visible,
.cafe-detail__report:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.cafe-detail__report {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  margin-top: 8px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--kd-ink);
  font-size: 0.75rem;
  font-weight: 700;
  font-family: inherit;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.cafe-detail__navigate,
.cafe-detail__call {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  min-height: 44px;
  text-decoration: none;
  -webkit-tap-highlight-color: transparent;
}

.cafe-detail__action-face {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 16px;
  border-radius: 16px;
  font-size: 0.7875rem;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
}

.cafe-detail__action-face--primary {
  border: 1px solid var(--cafe-button);
  background: var(--cafe-button);
  color: var(--cafe-on-button);
}

.cafe-detail__action-face--quiet {
  border: 1px solid color-mix(in srgb, var(--cafe-text) 22%, transparent);
  background: var(--cafe-background);
  color: var(--cafe-text);
}

.cafe-detail__prompt,
.cafe-detail__crowd {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin: 8px 0 0;
  color: var(--cafe-text);
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1.2;
}

.cafe-detail__prompt {
  font-weight: 400;
}

.cafe-detail__presses {
  display: flex;
  flex-wrap: nowrap;
  gap: 12px 14px;
  margin: 12px 0 2px;
  padding: 16px 0 18px;
  overflow-x: auto;
  overflow-y: hidden;
  overscroll-behavior-x: contain;
  scroll-snap-type: x proximity;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  list-style: none;
  border-top: 1px solid color-mix(in srgb, var(--kd-ink) 12%, transparent);
}

.cafe-detail__presses::-webkit-scrollbar {
  display: none;
}

.cafe-detail__presses::after {
  content: '';
  flex: 0 0 6px;
}

.cafe-detail__press {
  position: relative;
  display: grid;
  flex: 0 0 auto;
  gap: 2px;
  min-width: 138px;
  padding: 12px 28px 10px 12px;
  border: 1px solid color-mix(in srgb, var(--cafe-button) 34%, transparent);
  border-radius: 8px;
  background: color-mix(in srgb, var(--cafe-button) 16%, var(--cafe-background));
  color: var(--cafe-text);
  transform: rotate(var(--tilt, -2.2deg));
  transform-origin: 40% 20%;
  scroll-snap-align: start;
  animation: cafe-press 640ms cubic-bezier(0.16, 1, 0.3, 1) both;
  animation-delay: calc(var(--i, 0) * 90ms);
}

.cafe-detail__press[data-stamp='community'] {
  background: color-mix(in srgb, var(--cafe-button) 8%, var(--cafe-background));
}

.cafe-detail__press[data-stamp='recheck'],
.cafe-detail__press.is-no {
  background: color-mix(in srgb, #8c3a2f 10%, var(--cafe-background));
  border-color: color-mix(in srgb, #8c3a2f 45%, transparent);
}

.cafe-detail__press.is-soft {
  background: var(--cafe-background);
  border-style: dashed;
}

.cafe-detail__vibe-block {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
  margin: 4px 0 8px;
}

.cafe-detail__vibe-label {
  margin: 8px 0 0;
  color: var(--cafe-text);
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1.2;
}

.cafe-detail__vibes {
  display: flex;
  flex-wrap: nowrap;
  gap: 2px;
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  margin: 0;
  padding: 0 0 6px;
  overflow-x: auto;
  overflow-y: hidden;
  overscroll-behavior-x: contain;
  scroll-snap-type: x proximity;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  list-style: none;
  touch-action: pan-x;
}

.cafe-detail__vibes::-webkit-scrollbar {
  display: none;
}

.cafe-detail__vibes::after {
  content: '';
  flex: 0 0 10px;
}

.cafe-detail__vibe-slot {
  display: flex;
  flex: 0 0 auto;
  padding: 8px 6px 10px;
  scroll-snap-align: start;
}

.cafe-detail__vibe {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 10px;
  border: 1px solid var(--vibe-color, var(--cafe-button));
  border-radius: 8px;
  background: color-mix(in srgb, var(--vibe-color, var(--cafe-button)) 22%, var(--cafe-background));
  color: var(--kd-ink);
  font-size: 0.72rem;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
  transform: rotate(var(--tilt, -1.6deg));
  transform-origin: 30% 80%;
}

.cafe-detail__vibe :deep(svg) {
  color: var(--vibe-color, var(--cafe-button));
  flex-shrink: 0;
}

.cafe-detail__press-seal {
  position: absolute;
  top: 8px;
  right: 8px;
  display: grid;
  place-items: center;
  color: var(--cafe-button);
}

.cafe-detail__press[data-stamp='recheck'] .cafe-detail__press-seal,
.cafe-detail__press.is-no .cafe-detail__press-seal {
  color: #8c3a2f;
}

.cafe-detail__press-amenity {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1.2;
}

.cafe-detail__press-amenity :deep(svg) {
  color: var(--cafe-button);
}

.cafe-detail__press-mark {
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: -0.03em;
  white-space: nowrap;
}

.cafe-detail__press-date {
  margin-top: 2px;
  color: color-mix(in srgb, var(--cafe-text) 72%, var(--cafe-background));
  font-size: 0.75rem;
  font-weight: 400;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
}

.cafe-detail__crowd-block {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  margin-top: 10px;
}

.cafe-detail__crowd {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  max-width: 100%;
  margin: 0;
  padding: 6px 10px 6px 8px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: var(--cafe-background);
  color: var(--cafe-text);
}

.cafe-detail__crowd.is-empty {
  gap: 8px;
  padding: 0;
  border: 0;
  background: transparent;
}

.cafe-detail__meter {
  display: flex;
  align-items: center;
  gap: 3px;
}

.cafe-detail__seat {
  display: grid;
  width: 14px;
  height: 18px;
  transform-origin: 50% 80%;
}

.cafe-detail__seat svg {
  display: block;
  width: 14px;
  height: 18px;
  overflow: visible;
}

.cafe-detail__bean {
  fill: none;
  stroke: color-mix(in srgb, var(--kd-ink) 28%, transparent);
  stroke-width: 1.35;
  stroke-linejoin: round;
}

.cafe-detail__crease {
  fill: none;
  stroke: color-mix(in srgb, var(--kd-ink) 22%, transparent);
  stroke-width: 1.15;
  stroke-linecap: round;
}

.cafe-detail__seat.is-on {
  animation: cafe-bean-pop 420ms cubic-bezier(0.16, 1, 0.3, 1) both;
  animation-delay: calc((var(--seat, 1) - 1) * 70ms);
}

.cafe-detail__seat.is-on .cafe-detail__bean {
  fill: var(--cafe-button);
  stroke: var(--kd-ink);
}

.cafe-detail__seat.is-on .cafe-detail__crease {
  stroke: var(--kd-ink);
}

.cafe-detail__crowd.is-full .cafe-detail__seat.is-on .cafe-detail__bean {
  fill: #8c3a2f;
  stroke: #8c3a2f;
}

.cafe-detail__crowd.is-full .cafe-detail__seat.is-on .cafe-detail__crease {
  stroke: #faf8f5;
}

.cafe-detail__crowd-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.cafe-detail__crowd-copy strong {
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: -0.02em;
  overflow-wrap: anywhere;
}

.cafe-detail__crowd-copy span {
  color: color-mix(in srgb, var(--cafe-text) 72%, var(--cafe-background));
  font-size: 0.6875rem;
  font-weight: 400;
  line-height: 1.2;
}

.cafe-detail__month {
  margin: 0;
  color: color-mix(in srgb, var(--cafe-text) 72%, var(--cafe-background));
  font-size: 0.75rem;
  font-weight: 400;
  line-height: 1.3;
}

.cafe-detail__address {
  margin: 10px 0 0;
  color: var(--cafe-text);
  font-size: 0.75rem;
  line-height: 1.35;
}

.cafe-detail__rating {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
  color: var(--cafe-text);
}

.cafe-detail__score {
  font-size: 0.75rem;
  font-weight: 700;
}

.cafe-detail__stars {
  display: flex;
  gap: 2px;
  color: var(--cafe-button);
}

.cafe-detail__rating-label {
  color: var(--cafe-text);
  font-size: 0.75rem;
  font-weight: 400;
}

.cafe-detail__actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 12px;
}

.cafe-detail__status {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}

.cafe-detail__chip {
  margin: 0;
  padding: 6px 12px;
  border-radius: 16px;
  color: #ffffff;
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1.2;
}

.cafe-detail__chip.is-open {
  background: var(--kd-ink);
}

.cafe-detail__chip.is-closed {
  background: #8c3a2f;
}

.cafe-detail__hours {
  margin: 0;
  min-width: 0;
  color: var(--cafe-text);
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1.2;
}

.cafe-detail__scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0 20px calc(16px + env(safe-area-inset-bottom));
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  touch-action: pan-y;
  scrollbar-width: thin;
  scrollbar-color: var(--kd-ink-25) transparent;
}

.cafe-detail--page .cafe-detail__scroll {
  flex: none;
  overflow: visible;
  padding: 0 0 12px;
}

.cafe-detail--page .cafe-detail__gallery,
.cafe-detail--page .cafe-detail__poster {
  padding: 16px 20px 20px;
  background: var(--cafe-background);
  border-bottom: 1px solid color-mix(in srgb, var(--kd-ink) 16%, transparent);
}

.cafe-detail--page .cafe-detail__hero {
  height: 220px;
}

.cafe-detail--page .cafe-detail__insight,
.cafe-detail--page .cafe-detail__review-block,
.cafe-detail--page .cafe-detail__reviews,
.cafe-detail--page :deep(.cafe-owner),
.cafe-detail--page .cafe-detail__scroll > .cafe-detail__prompt,
.cafe-detail--page .cafe-detail__map {
  margin-right: 20px;
  margin-left: 20px;
}

.cafe-detail__leave:not(.cafe-detail__leave--quiet) {
  border-color: var(--cafe-button);
  background: var(--cafe-button);
  color: var(--cafe-on-button);
}

.cafe-detail__leave--quiet {
  border-color: color-mix(in srgb, var(--cafe-text) 34%, transparent);
  background: var(--cafe-background);
  color: var(--cafe-text);
}

.cafe-detail__poster {
  --cafe-poster-height: 150px;
  padding: 0 16px 12px;
}

.cafe-detail--page .cafe-detail__poster {
  --cafe-poster-height: 160px;
}

@media (min-width: 600px) {
  .cafe-detail__poster {
    --cafe-poster-height: 180px;
  }

  .cafe-detail--page .cafe-detail__poster {
    --cafe-poster-height: 200px;
  }
}

@media (min-width: 840px) {
  .cafe-detail__poster {
    --cafe-poster-height: 200px;
  }

  .cafe-detail--page .cafe-detail__poster {
    --cafe-poster-height: 220px;
  }
}

.cafe-detail__poster-btn {
  display: block;
  width: 100%;
  height: var(--cafe-poster-height);
  max-height: var(--cafe-poster-height);
  padding: 0;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: var(--cafe-background);
  cursor: zoom-in;
  -webkit-tap-highlight-color: transparent;
}

.cafe-detail__poster-btn img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  pointer-events: none;
}

.cafe-detail__hero {
  display: block;
  width: 100%;
  overflow: hidden;
  height: 175px;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #f2f2f2;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: zoom-in;
  -webkit-tap-highlight-color: transparent;
}

.cafe-detail__hero.is-mark {
  cursor: default;
}

.cafe-detail__hero img,
.cafe-detail__thumb img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cafe-detail__hero.is-mark {
  background: var(--cafe-background);
}

.cafe-detail__hero.is-mark img {
  object-fit: contain;
  padding: 28px 40px;
}

.cafe-detail__hero.is-broken,
.cafe-detail__thumb.is-broken {
  background: #f2f2f2;
}

.cafe-detail__hero.is-broken img,
.cafe-detail__thumb.is-broken img {
  display: none;
}

.cafe-detail__thumbs {
  display: flex;
  gap: 10px;
  overflow-x: auto;
  overflow-y: hidden;
  scroll-snap-type: x mandatory;
  scroll-padding-inline: 2px;
  overscroll-behavior-x: contain;
  touch-action: pan-x pan-y;
  margin-top: 10px;
  padding: 4px 2px 6px;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
}

.cafe-detail__thumbs::-webkit-scrollbar {
  display: none;
}

.cafe-detail__thumb {
  flex: 0 0 88px;
  width: 88px;
  overflow: hidden;
  height: 71px;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: var(--cafe-background);
  cursor: pointer;
  scroll-snap-align: start;
  -webkit-tap-highlight-color: transparent;
}

.cafe-detail__thumb.is-active {
  box-shadow: 0 0 0 2px #ffffff, 0 0 0 4px var(--kd-primary);
}

.cafe-gallery {
  width: min(960px, calc(100vw - 24px));
  max-height: calc(100vh - 24px);
  margin: auto;
  padding: 0;
  overflow: hidden;
  border: 0;
  background: transparent;
  color: var(--kd-ink);
  touch-action: none;
}

.cafe-gallery[open] {
  animation: cafe-gallery-in 280ms cubic-bezier(0.16, 1, 0.3, 1);
}

.cafe-gallery::backdrop {
  background: color-mix(in srgb, #1c1917 72%, transparent);
}

.cafe-gallery[open]::backdrop {
  animation: cafe-gallery-backdrop 280ms ease-out;
}

.cafe-gallery__stage {
  display: grid;
  place-items: center;
  min-height: min(62vh, 520px);
  overflow: hidden;
  touch-action: none;
  cursor: zoom-in;
  user-select: none;
}

.cafe-gallery__stage.is-zoomed {
  cursor: grab;
}

.cafe-gallery__stage.is-busy {
  cursor: grabbing;
}

.cafe-gallery__frame {
  display: grid;
  place-items: center;
  max-width: 100%;
  transform-origin: center center;
  will-change: transform;
}

.cafe-gallery__frame:not(.is-busy) {
  transition: transform 180ms cubic-bezier(0.16, 1, 0.3, 1);
}

.cafe-gallery__image {
  display: block;
  width: auto;
  max-width: 100%;
  max-height: min(80vh, calc(100vh - 112px));
  object-fit: contain;
  border-radius: 16px;
  background: #1c1917;
  pointer-events: none;
  animation: cafe-gallery-photo 280ms cubic-bezier(0.16, 1, 0.3, 1);
}

.cafe-gallery__count {
  margin: 10px 0 0;
  color: #faf8f5;
  font-size: 0.7875rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-align: center;
}

.cafe-gallery__close,
.cafe-gallery__nav {
  position: absolute;
  z-index: 2;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid color-mix(in srgb, #faf8f5 34%, transparent);
  border-radius: 16px;
  background: color-mix(in srgb, #1c1917 55%, transparent);
  color: #faf8f5;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.cafe-gallery__close {
  top: 8px;
  right: 8px;
}

.cafe-gallery__nav--prev {
  top: 50%;
  left: 8px;
  transform: translateY(-50%);
}

.cafe-gallery__nav--next {
  top: 50%;
  right: 8px;
  transform: translateY(-50%);
}

.cafe-gallery__close:focus-visible,
.cafe-gallery__nav:focus-visible,
.cafe-detail__hero:focus-visible,
.cafe-detail__poster-btn:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.cafe-detail__insight {
  display: flex;
  gap: 12px;
  margin-top: 22px;
  color: var(--cafe-text);
}

.cafe-detail__insight > :first-child {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--cafe-button);
}

.cafe-detail__insight h3 {
  margin: 0;
  font-size: 0.7875rem;
  font-weight: 700;
  line-height: 1.35;
}

.cafe-detail__said {
  display: block;
  margin-bottom: 2px;
  font-size: 0.75rem;
  font-weight: 400;
}

.cafe-detail__insight p {
  margin: 6px 0 0;
  font-size: 0.7875rem;
  line-height: 1.35;
}

.cafe-detail__review-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 22px;
}

.cafe-detail__map-slot {
  height: 240px;
  margin-top: 32px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: var(--cafe-background);
}

.cafe-detail--page :deep(.cafe-pin-map__frame),
.cafe-detail--page .cafe-detail__map-slot {
  height: 260px;
}

.cafe-detail__leave {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 44px;
  margin: 0;
  padding: 0 16px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: var(--cafe-background);
  color: var(--cafe-text);
  font-size: 0.95rem;
  font-weight: 700;
  font-family: inherit;
  cursor: pointer;
}

.cafe-detail__reviews {
  margin-top: 22px;
  padding-top: 18px;
  border-top: 1px solid color-mix(in srgb, var(--kd-ink) 16%, transparent);
}

.cafe-detail__reviews h3 {
  margin: 0 0 12px;
  color: var(--cafe-text);
  font-size: 0.95rem;
  font-weight: 700;
}

.cafe-detail__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 12px 20px 8px;
  color: var(--cafe-text);
  text-align: center;
}

.cafe-detail__empty :deep(svg) {
  color: var(--cafe-button);
}

.cafe-detail__empty p {
  margin: 0;
  font-size: 0.7875rem;
  font-weight: 700;
  line-height: 1.35;
}

.cafe-review {
  padding: 16px 0;
  border-bottom: 1px solid color-mix(in srgb, var(--kd-ink) 12%, transparent);
  color: var(--cafe-text);
}

.cafe-review:last-child {
  border-bottom: 0;
}

.cafe-review__meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}

.cafe-review__avatar {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--cafe-button);
  color: var(--cafe-on-button);
  font-size: 0.75rem;
  font-weight: 700;
}

.cafe-review__name {
  margin: 0;
  flex: 1;
  font-size: 0.7875rem;
  font-weight: 700;
}

.cafe-review__vote {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 15px;
  padding: 2px 6px;
  border-radius: 8px;
  background: var(--kd-ink);
  color: #ffffff;
  font-size: 0.6875rem;
  font-weight: 700;
}

.cafe-review p {
  margin: 0;
  font-size: 0.7875rem;
  line-height: 1.4;
}

.cafe-detail--page :deep(.cafe-owner) {
  margin-bottom: calc(20px + max(var(--kd-tabbar-inset), env(safe-area-inset-bottom)));
}

:root.is-android .cafe-detail__leave,
:root.is-android .cafe-detail__page-actions .cafe-detail__action-face {
  min-height: 48px;
}

.cafe-detail__navigate:focus-visible,
.cafe-detail__call:focus-visible,
.cafe-detail__leave:focus-visible,
.cafe-detail__thumb:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.cafe-detail__thumb:focus-visible {
  border-radius: 16px;
}

.cafe-detail__action-face--primary:active,
.cafe-detail__action-face--quiet:active,
.cafe-detail__leave:active,
.cafe-detail__thumb:active,
.cafe-detail__close:active {
  box-shadow: inset 0 3px 0 color-mix(in srgb, var(--kd-ink) 22%, transparent);
}

@media (hover: hover) {
  .cafe-detail__close:hover {
    border-color: color-mix(in srgb, var(--kd-ink) 55%, transparent);
    background: color-mix(in srgb, var(--cafe-text) 8%, var(--cafe-background));
  }

  .cafe-detail__navigate:hover .cafe-detail__action-face--primary {
    box-shadow: inset 0 3px 0 color-mix(in srgb, var(--kd-ink) 22%, transparent);
  }

  .cafe-detail__call:hover .cafe-detail__action-face--quiet {
    border-color: color-mix(in srgb, var(--cafe-text) 34%, transparent);
  }

  .cafe-detail__leave:not(.cafe-detail__leave--quiet):hover {
    background: var(--cafe-button);
    box-shadow: inset 0 3px 0 color-mix(in srgb, var(--kd-ink) 22%, transparent);
  }

  .cafe-detail__leave--quiet:hover {
    background: color-mix(in srgb, var(--cafe-text) 8%, var(--cafe-background));
    box-shadow: none;
  }
}

.cafe-detail__save,
.cafe-detail__action-face--primary,
.cafe-detail__leave:not(.cafe-detail__leave--quiet),
.cafe-detail__stars {
  transition: background-color 180ms ease, border-color 180ms ease, color 180ms ease;
}

@media (prefers-reduced-motion: reduce) {
  .cafe-detail,
  .cafe-detail__header h2,
  .cafe-detail__save,
  .cafe-detail__action-face--primary,
  .cafe-detail__leave:not(.cafe-detail__leave--quiet),
  .cafe-detail__stars {
    transition: none;
  }

  .cafe-gallery[open],
  .cafe-gallery[open]::backdrop,
  .cafe-gallery__image {
    animation: none;
  }

  .cafe-gallery__frame:not(.is-busy) {
    transition: none;
  }

  .cafe-detail__press,
  .cafe-detail__vibe {
    animation: none;
    transform: rotate(var(--tilt, 0deg));
  }

  .cafe-detail__seat.is-on {
    animation: none;
  }

  .cafe-detail__action-face--primary:active,
  .cafe-detail__action-face--quiet:active,
  .cafe-detail__leave:active,
  .cafe-detail__thumb:active,
  .cafe-detail__close:active {
    box-shadow: none;
  }
}

@keyframes cafe-gallery-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes cafe-gallery-backdrop {
  from {
    background: transparent;
  }
  to {
    background: color-mix(in srgb, #1c1917 72%, transparent);
  }
}

@keyframes cafe-gallery-photo {
  from {
    opacity: 0;
    transform: scale(0.96) translateY(10px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes cafe-bean-pop {
  from {
    opacity: 0.4;
    filter: blur(2px);
    transform: scale(0.72) translateY(4px);
  }
  to {
    opacity: 1;
    filter: none;
    transform: none;
  }
}

@keyframes cafe-press {
  0% {
    opacity: 0.35;
    filter: blur(2px);
    clip-path: inset(-30% -30% 72% -30%);
    transform: rotate(calc(var(--tilt, 0deg) - 18deg)) scale(1.2) translateY(-12px);
  }
  58% {
    opacity: 1;
    filter: blur(0);
    clip-path: inset(-30%);
    transform: rotate(calc(var(--tilt, 0deg) + 1.8deg)) scale(0.97) translateY(1px);
  }
  100% {
    opacity: 1;
    filter: none;
    clip-path: inset(-30%);
    transform: rotate(var(--tilt, 0deg)) scale(1);
  }
}
</style>
