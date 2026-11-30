<script setup lang="ts">
import type { AdminFieldMeta } from '#framework/admin-types'

const props = defineProps<{
  field: AdminFieldMeta
  value: unknown
  /** Display label for relation values. */
  relationLabel?: string
}>()

const text = computed(() => {
  const v = props.value
  if (v === null || v === undefined || v === '') return ''
  if (props.field.widget === 'json') return JSON.stringify(v)
  return String(v)
})
</script>

<template>
  <span v-if="value === null || value === undefined || value === ''" class="text-dimmed">—</span>
  <UBadge
    v-else-if="field.widget === 'boolean'"
    :color="value ? 'success' : 'neutral'"
    variant="subtle"
    :icon="value ? 'i-lucide-check' : 'i-lucide-x'"
    :label="value ? 'Yes' : 'No'"
  />
  <NuxtTime
    v-else-if="field.widget === 'datetime'"
    :datetime="String(value)"
    date-style="medium"
    time-style="short"
  />
  <NuxtTime v-else-if="field.widget === 'date'" :datetime="String(value)" date-style="medium" />
  <ULink
    v-else-if="(field.widget === 'relation' || field.widget === 'rawId') && field.relation?.model"
    :to="`/admin/${field.relation.model}/${encodeURIComponent(String(value))}`"
    class="text-primary hover:underline"
  >
    {{ relationLabel ?? text }}
  </ULink>
  <span v-else class="block max-w-xs truncate" :title="text">{{ text }}</span>
</template>
