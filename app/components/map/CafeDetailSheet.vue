<template>
  <IonModal
    :is-open="open"
    :initial-breakpoint="compact ? PEEK : undefined"
    :breakpoints="compact ? BREAKPOINTS : undefined"
    :handle="compact"
    :handle-behavior="compact ? 'cycle' : undefined"
    :backdrop-breakpoint="compact ? EXPANDED : undefined"
    :show-backdrop="false"
    class="cafe-detail-modal"
    :style="sheetThemeStyle"
    @didPresent="onPresent"
    @didDismiss="onDismiss"
  >
    <div class="cafe-sheet" :style="sheetThemeStyle">
      <CafeDetailContent
        v-if="cafe"
        :key="cafe.id"
        :cafe="cafe"
        variant="sheet"
        :show-close="!compact"
        @review="emit('review')"
        @checkin="emit('checkin')"
        @close="onClose"
      />
    </div>
  </IonModal>
</template>

<script lang="ts" setup>
import type { Cafe } from '~/types/cafe'
import CafeDetailContent from '~/components/cafe/CafeDetailContent.vue'
import { cafeThemeStyle } from '~/utils/cafe-theme'

const SHEET_HEIGHT = 0.88
const PEEK_VIEWPORT = 0.62
const PEEK = PEEK_VIEWPORT / SHEET_HEIGHT
const EXPANDED = 1
const BREAKPOINTS = [0, PEEK, EXPANDED]
const { compact } = useViewportLayout()

const props = defineProps<{
  open: boolean
  cafe: Cafe | null
}>()

const sheetThemeStyle = computed(() => cafeThemeStyle(
  props.cafe?.themeButtonHex,
  props.cafe?.themeTextHex,
  props.cafe?.themeBackgroundHex,
))

const emit = defineEmits<{
  'update:open': [value: boolean]
  present: []
  dismissed: []
  review: []
  checkin: []
}>()

// Ionic's sheet gesture can't tell a custom scroller from the sheet body, so
// keep touches that start in the scroller from reaching it. The handle/header
// still drags the sheet; content scrolls freely.
let scroller: HTMLElement | null = null
const stop = (e: Event) => e.stopPropagation()
const bindScroller = () => {
  scroller?.removeEventListener('touchstart', stop)
  scroller?.removeEventListener('pointerdown', stop)
  scroller = document.querySelector<HTMLElement>('ion-modal.cafe-detail-modal .cafe-detail__scroll')
  scroller?.addEventListener('touchstart', stop, { passive: true })
  scroller?.addEventListener('pointerdown', stop)
}
watch(() => props.cafe, () => nextTick(bindScroller))
watch(() => props.cafe?.id, () => nextTick(() => {
  document.querySelector<HTMLElement>('ion-modal.cafe-detail-modal .cafe-detail__scroll')?.scrollTo({ top: 0 })
}))
onBeforeUnmount(() => { scroller?.removeEventListener('touchstart', stop); scroller?.removeEventListener('pointerdown', stop) })
const onPresent = () => { bindScroller(); emit('present') }
const onClose = () => {
  emit('update:open', false)
}
const onDismiss = () => {
  emit('update:open', false)
  emit('dismissed')
}
</script>

<style>
ion-modal.cafe-detail-modal {
  contain: none;
  pointer-events: none;
  --height: 88%;
  --width: 100%;
  --border-radius: 16px;
  --background: var(--cafe-background, #ffffff);
  --box-shadow: 0 -4px 20px color-mix(in srgb, #1c1917 12%, transparent);
  --backdrop-opacity: 0;
}

ion-modal.cafe-detail-modal::part(backdrop) {
  display: none;
  pointer-events: none;
}

ion-modal.cafe-detail-modal::part(content) {
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

ion-modal.cafe-detail-modal .ion-page {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  height: 100%;
  overflow: hidden;
}

.cafe-sheet {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  height: 100%;
  overflow: hidden;
  background: var(--cafe-background, #ffffff);
}

ion-modal.cafe-detail-modal::part(handle) {
  width: 50px;
  height: 5px;
  margin-top: 12px;
  border-radius: 999px;
  background: color-mix(in srgb, #1c1917 25%, transparent);
}

</style>
