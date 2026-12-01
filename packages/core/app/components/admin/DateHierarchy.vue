<script setup lang="ts">
import type { AdminDateHierarchy } from '#framework/admin-types'

/** Django `date_hierarchy`: All dates › year › month › day drill-down with counts. */
const props = defineProps<{ data: AdminDateHierarchy }>()
// `undefined` parts clear that level (e.g. picking the selected day again deselects it).
const emit = defineEmits<{ select: [{ year?: number | undefined, month?: number | undefined, day?: number | undefined }] }>()
const { t, locale } = useI18n()

const monthName = (month: number, style: 'long' | 'short' = 'long'): string =>
  new Date(Date.UTC(2000, month - 1, 1)).toLocaleString(locale.value, { month: style, timeZone: 'UTC' })

const trail = computed(() => {
  const { year, month, day } = props.data.selected
  const items: { label: string, parts: { year?: number, month?: number, day?: number } }[] = [{ label: t('knit.admin.dates.allDates'), parts: {} }]
  if (year) items.push({ label: String(year), parts: { year } })
  if (year && month) items.push({ label: monthName(month), parts: { year, month } })
  if (year && month && day) items.push({ label: String(day), parts: { year, month, day } })
  return items
})

function bucketLabel(value: number): string {
  if (props.data.level === 'year') return String(value)
  if (props.data.level === 'month') return monthName(value, 'short')
  return String(value)
}

function pick(value: number): void {
  const { year, month } = props.data.selected
  if (props.data.level === 'year') emit('select', { year: value })
  else if (props.data.level === 'month') emit('select', { year, month: value })
  else emit('select', { year, month, day: value === props.data.selected.day ? undefined : value })
}
</script>

<template>
  <nav :aria-label="t('knit.admin.dates.nav')" class="flex shrink-0 flex-wrap items-center gap-x-1 gap-y-2 text-sm">
    <UIcon name="i-lucide-calendar-days" class="size-4 text-muted" />
    <template v-for="(item, i) in trail" :key="item.label">
      <UIcon v-if="i > 0" name="i-lucide-chevron-right" class="size-3.5 text-dimmed" />
      <UButton
        :label="item.label"
        size="xs"
        :color="i === trail.length - 1 ? 'primary' : 'neutral'"
        :variant="i === trail.length - 1 ? 'soft' : 'ghost'"
        @click="emit('select', item.parts)"
      />
    </template>
    <USeparator orientation="vertical" class="mx-1 h-5" />
    <UButton
      v-for="bucket in data.buckets"
      :key="bucket.value"
      size="xs"
      :color="data.level === 'day' && data.selected.day === bucket.value ? 'primary' : 'neutral'"
      :variant="data.level === 'day' && data.selected.day === bucket.value ? 'solid' : 'outline'"
      @click="pick(bucket.value)"
    >
      {{ bucketLabel(bucket.value) }}
      <span class="tabular-nums opacity-70">{{ bucket.count }}</span>
    </UButton>
    <span v-if="!data.buckets.length" class="text-xs text-muted">{{ t('knit.admin.dates.noDates') }}</span>
  </nav>
</template>
