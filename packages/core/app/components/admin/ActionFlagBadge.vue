<script setup lang="ts">
import type { AdminActionFlag } from '#framework/admin-types'

const props = defineProps<{ flag: AdminActionFlag }>()

const FLAGS = {
  add: { color: 'success', icon: 'i-lucide-plus' },
  change: { color: 'info', icon: 'i-lucide-pencil' },
  delete: { color: 'error', icon: 'i-lucide-trash-2' },
  action: { color: 'warning', icon: 'i-lucide-zap' },
} as const

const config = computed(() => FLAGS[props.flag])
</script>

<template>
  <UBadge :color="config.color" variant="subtle" :icon="config.icon" :label="$t(`knit.admin.flags.${flag}`)" size="sm" />
</template>
