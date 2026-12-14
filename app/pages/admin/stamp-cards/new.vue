<template>
  <IonPage>
    <AdminShell
      title="New stamp card"
      lede="Design the card, set its rules and rewards, then pick any approved cafes. Customers see it once it is live."
      :status="pageStatus"
      :error="admin.error.value"
    >
      <AdminLoyaltyCardForm
        :cafe-options="cafeOptions"
        :picker-status="pickerStatus"
        :saving="saving"
        :form-error="formError"
        submit-label="Create stamp card"
        @submit="onSubmit"
        @invalid="onInvalid"
      />
    </AdminShell>
  </IonPage>
</template>

<script lang="ts" setup>
import AdminLoyaltyCardForm from '~/components/admin/AdminLoyaltyCardForm.vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import { adminActionErrorMessage } from '~/utils/admin-feedback'
import { adminLoyaltyCafeOptions, type AdminLoyaltyFormSubmit } from '~/utils/admin-loyalty'

definePageMeta({
  middleware: ['auth', 'admin'],
})

const admin = useAdminData()
const loyalty = useAdminLoyalty()
const toast = useAdminToast()
const saving = ref(false)
const formError = ref('')

const pageStatus = computed(() => (admin.status.value === 'forbidden' ? 'forbidden' as const : 'ready' as const))
const cafeOptions = computed(() => adminLoyaltyCafeOptions(admin.shops.value))
const pickerStatus = computed(() => {
  if (admin.status.value === 'ready') return 'ready' as const
  if (admin.status.value === 'error' || admin.status.value === 'forbidden') return 'error' as const
  return 'loading' as const
})

const onInvalid = (message: string) => {
  toast.warning('Check the card', message)
}

const onSubmit = async (payload: AdminLoyaltyFormSubmit) => {
  saving.value = true
  formError.value = ''
  try {
    const created = await loyalty.saveCard({
      draft: payload.draft,
      shopIds: payload.shopIds,
      enabled: payload.enabled,
      force: false,
      backgroundFile: payload.backgroundFile,
    })
    toast.success('Stamp card created', `${created.name} is on ${created.shop_ids.length} cafe${created.shop_ids.length === 1 ? '' : 's'}.`)
    await navigateTo(`/admin/stamp-cards/${created.id}`)
  } catch (err) {
    formError.value = adminActionErrorMessage(err, 'Could not save this stamp card.')
    toast.error('Could not save this stamp card', formError.value)
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  void admin.load({ silent: true })
})
</script>
