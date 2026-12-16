<template>
  <div
    class="event-detail"
    :class="[
      `event-detail--${variant}`,
      { 'event-detail--flush': !showHeader },
    ]"
  >
    <header v-if="showHeader" class="event-detail__header">
      <h2>{{ event.name }}</h2>
      <button
        v-if="showClose"
        type="button"
        class="event-detail__close"
        aria-label="Close event details"
        @pointerdown.stop
        @click.stop="emit('close')"
      >
        <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
          <path d="M5 5l14 14M19 5 5 19" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" />
        </svg>
      </button>
    </header>

    <div class="event-detail__scroll">
      <div class="event-detail__body">
        <button
          type="button"
          class="event-detail__poster"
          :aria-label="`View ${event.name} poster`"
          @click="openPhoto(event.poster, `${event.name} poster`, $event)"
        >
          <img :src="event.poster" :alt="`${event.name} poster`" width="720" height="480" />
        </button>

        <ul class="event-detail__facts" aria-label="Event details">
          <li>
            <Calendar :size="15" :stroke-width="2.25" aria-hidden="true" />
            <span>
              <strong>When</strong>
              {{ event.whenLabel }}
            </span>
          </li>
          <li>
            <MapPin :size="15" :stroke-width="2.25" aria-hidden="true" />
            <span>
              <strong>Where</strong>
              {{ event.address }}
            </span>
          </li>
        </ul>

        <div class="event-detail__actions">
          <a
            class="event-detail__navigate"
            :href="mapsHref"
            :target="mapsOpensInNewTab ? '_blank' : undefined"
            :rel="mapsOpensInNewTab ? 'noopener noreferrer' : undefined"
            aria-label="Navigate to this event in Maps"
          >
            <Navigation :size="16" :stroke-width="2.25" aria-hidden="true" />
            Navigate to this event
          </a>
        </div>

        <p v-if="event.description" class="event-detail__about">{{ event.description }}</p>

        <div class="event-detail__map">
          <ClientOnly>
            <CafePinMap
              kind="event"
              passthrough-scroll
              :lat="event.lat"
              :lng="event.lng"
              :name="event.name"
              :address="event.address"
              :maps-href="mapsHref"
            />
          </ClientOnly>
        </div>

        <div v-if="event.gallery.length" class="event-detail__gallery" aria-label="More photos">
          <button
            v-for="(photo, index) in event.gallery"
            :key="`${photo}-${index}`"
            type="button"
            class="event-detail__shot"
            :aria-label="`View ${event.name} photo ${index + 1}`"
            @click="openPhoto(photo, `${event.name} photo ${index + 1}`, $event)"
          >
            <img
              :src="photo"
              :alt="`${event.name} photo ${index + 1}`"
              width="240"
              height="180"
            />
          </button>
        </div>
      </div>
    </div>

    <dialog
      :id="viewerId"
      ref="viewer"
      class="event-detail__viewer"
      :aria-labelledby="viewerTitleId"
      @close="onViewerClose"
      @click="onViewerBackdrop"
    >
      <h3 :id="viewerTitleId" class="sr-only">{{ viewerAlt }}</h3>
      <img v-if="viewerSrc" :src="viewerSrc" :alt="viewerAlt" />
      <button
        type="button"
        class="event-detail__viewer-close"
        aria-label="Close photo"
        @click="closePhoto"
      >
        <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
          <path d="M5 5l14 14M19 5 5 19" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" />
        </svg>
      </button>
    </dialog>
  </div>
</template>

<script lang="ts" setup>
import { Capacitor } from '@capacitor/core'
import { Calendar, MapPin, Navigation } from 'lucide-vue-next'
import CafePinMap from '~/components/map/CafePinMap.client.vue'
import type { KapeEvent } from '~/types/event'
import {
  directionsUrl,
  mapsAppForClient,
  mapsLinkOpensInNewTab,
  type MapsAppKind,
} from '~/utils/maps'

const props = withDefaults(defineProps<{
  event: KapeEvent
  variant?: 'page' | 'sheet'
  showClose?: boolean
  showHeader?: boolean
}>(), {
  variant: 'page',
  showClose: false,
  showHeader: true,
})

const emit = defineEmits<{
  close: []
}>()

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
const mapsHref = computed(() => directionsUrl(props.event.lat, props.event.lng, mapsKind.value))
const mapsOpensInNewTab = computed(() => mapsLinkOpensInNewTab(mapsKind.value, mapsPlatform.value))
const viewer = ref<HTMLDialogElement | null>(null)
const viewerSrc = ref('')
const viewerAlt = ref('')
const viewerId = useId()
const viewerTitleId = `${viewerId}-title`
let lastTrigger: HTMLElement | null = null

const openPhoto = (src: string, alt: string, event: MouseEvent) => {
  lastTrigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  viewerSrc.value = src
  viewerAlt.value = alt
  void nextTick(() => viewer.value?.showModal())
}

const closePhoto = () => {
  viewer.value?.close()
}

const onViewerBackdrop = (event: MouseEvent) => {
  if (event.target === viewer.value) closePhoto()
}

const onViewerClose = () => {
  viewerSrc.value = ''
  lastTrigger?.focus()
  lastTrigger = null
}

onBeforeUnmount(() => {
  if (viewer.value?.open) viewer.value.close()
})
</script>

<style scoped>
.event-detail {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
  padding: 0 20px calc(32px + env(safe-area-inset-bottom));
  color: var(--kd-ink);
  font-family: 'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

.event-detail--page {
  display: block;
  height: auto;
  overflow: visible;
  padding-top: 8px;
}

.event-detail--page .event-detail__header {
  margin-bottom: 8px;
}

.event-detail--page .event-detail__body {
  gap: 20px;
}

.event-detail--sheet {
  flex: 1 1 auto;
  min-height: 0;
  height: 100%;
  overflow: hidden;
  padding-top: 8px;
  padding-bottom: 0;
}

.event-detail--flush {
  display: block;
  height: auto;
  min-height: 0;
  overflow: visible;
  padding-top: 0;
  padding-bottom: calc(40px + env(safe-area-inset-bottom));
}

.event-detail__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-shrink: 0;
}

.event-detail__close {
  position: relative;
  z-index: 5;
  display: grid;
  place-items: center;
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: #ffffff;
  color: var(--kd-ink);
  cursor: pointer;
  touch-action: manipulation;
  pointer-events: auto;
  -webkit-tap-highlight-color: transparent;
}

.event-detail__close svg {
  display: block;
}

.event-detail__close:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.event-detail__header h2 {
  margin: 0;
  min-width: 0;
  flex: 1;
  font-size: 1.325rem;
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.03em;
  overflow-wrap: anywhere;
}

.event-detail__scroll {
  min-width: 0;
}

.event-detail__body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.event-detail--page .event-detail__scroll,
.event-detail--flush .event-detail__scroll {
  height: auto;
  overflow: visible;
}

.event-detail--sheet:not(.event-detail--flush) .event-detail__scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  padding-bottom: calc(40px + env(safe-area-inset-bottom));
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--kd-ink) 25%, transparent) transparent;
}

.event-detail__about {
  margin: 0;
  font-size: 0.7875rem;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.event-detail__facts {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 16px;
  list-style: none;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: #faf8f5;
}

.event-detail__facts li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
}

.event-detail__facts svg {
  flex: 0 0 auto;
  margin-top: 2px;
  color: var(--kd-accent);
}

.event-detail__facts span {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  font-size: 0.7875rem;
  line-height: 1.3;
}

.event-detail__facts strong {
  font-size: 0.75rem;
  font-weight: 700;
}

.event-detail__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.event-detail__navigate {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid var(--kd-accent);
  border-radius: 16px;
  background: var(--kd-accent);
  color: var(--kd-ink);
  font-family: inherit;
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
  text-decoration: none;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.event-detail__navigate:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.event-detail__poster,
.event-detail__shot {
  display: block;
  width: 100%;
  padding: 0;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: #faf8f5;
  cursor: zoom-in;
  -webkit-tap-highlight-color: transparent;
}

.event-detail__poster:focus-visible,
.event-detail__shot:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.event-detail__poster {
  flex-shrink: 0;
  aspect-ratio: 16 / 9;
}

.event-detail--page .event-detail__poster {
  aspect-ratio: 3 / 2;
}

.event-detail__poster img,
.event-detail__shot img {
  display: block;
  width: 100%;
  object-fit: cover;
  pointer-events: none;
}

.event-detail__poster img {
  height: 100%;
}

.event-detail__gallery {
  display: flex;
  gap: 10px;
  overflow-x: auto;
  overflow-y: visible;
  scroll-snap-type: x mandatory;
  padding-bottom: 8px;
  overscroll-behavior: contain;
  touch-action: pan-x pan-y;
  scrollbar-width: none;
}

.event-detail__gallery::-webkit-scrollbar {
  display: none;
}

.event-detail__shot {
  flex: 0 0 72%;
  scroll-snap-align: start;
}

.event-detail__shot img {
  height: auto;
  max-height: 180px;
}

.event-detail__viewer {
  position: relative;
  width: min(42rem, calc(100vw - 32px));
  max-height: min(42rem, calc(100vh - 32px));
  padding: 0;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #faf8f5;
  color: var(--kd-ink);
  box-shadow: 0 8px 28px color-mix(in srgb, #1c1917 18%, transparent);
}

.event-detail__viewer::backdrop {
  background: color-mix(in srgb, var(--kd-ink) 40%, transparent);
}

.event-detail__viewer img {
  display: block;
  width: 100%;
  max-height: min(38rem, calc(100vh - 72px));
  object-fit: contain;
  background: #faf8f5;
}

.event-detail__viewer-close {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 2;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: #ffffff;
  color: var(--kd-ink);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.event-detail__viewer-close svg {
  display: block;
}

.event-detail__viewer-close:focus-visible {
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

:root.is-android .event-detail__navigate {
  min-height: 48px;
}

@media (prefers-reduced-motion: reduce) {
  .event-detail__viewer,
  .event-detail__viewer::backdrop {
    animation: none;
  }
}
</style>
