<script setup lang="ts">
import type { AdminActionFlag } from '#framework/admin-types'

const props = defineProps<{ flag: AdminActionFlag }>()

const FLAGS = {
  add: { label: 'Added', color: 'success', icon: 'i-lucide-plus' },
  change: { label: 'Changed', color: 'info', icon: 'i-lucide-pencil' },
  delete: { label: 'Deleted', color: 'error', icon: 'i-lucide-trash-2' },
  action: { label: 'Action', color: 'warning', icon: 'i-lucide-zap' },
} as const

const config = computed(() => FLAGS[props.flag])
</script>

<template>
  <UBadge :color="config.color" variant="subtle" :icon="config.icon" :label="config.label" size="sm" />
</template>
