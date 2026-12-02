<script setup lang="ts">
/**
 * One dashboard card (`registerDashboardCard`): loads its data from `/api/_admin/_cards/<name>`
 * and renders its `app/admin/` component with `data` and `refresh`.
 */
import type { AdminCardDataResponse, AdminIndexCard } from '#knit/admin-types'

const props = defineProps<{
  card: AdminIndexCard
}>()

const { t } = useI18n()
const { data, error, status, refresh } = useFetch<AdminCardDataResponse>(`/api/_admin/_cards/${encodeURIComponent(props.card.name)}`, {
  key: `knit-admin-card-${props.card.name}`,
  immediate: props.card.hasData,
  lazy: true,
})
const reload = async (): Promise<void> => {
  await refresh()
}
const loading = computed(() => props.card.hasData && status.value === 'pending' && !data.value)
</script>

<template>
  <UCard v-if="error" class="h-full" :ui="{ body: 'sm:p-5' }">
    <UEmpty
      icon="i-lucide-cloud-alert"
      :title="t('knit.admin.dashboard.cardFailed', { card: card.title ?? card.name })"
      :description="adminParseError(error).message"
      :actions="[{ label: t('knit.common.retry'), icon: 'i-lucide-refresh-cw', color: 'neutral', variant: 'outline', onClick: reload }]"
      variant="naked"
      size="sm"
    />
  </UCard>
  <UCard v-else-if="loading" class="h-full" :ui="{ body: 'space-y-3 sm:p-5' }">
    <USkeleton class="h-4 w-1/3" />
    <USkeleton class="h-8 w-1/2" />
  </UCard>
  <AdminExtensionCard
    v-else
    :name="card.component.name"
    :title="card.title"
    :data="data?.data ?? null"
    :refresh="reload"
    v-bind="card.component.props ?? {}"
  />
</template>
