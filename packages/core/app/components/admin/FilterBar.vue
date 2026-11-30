<script setup lang="ts">
import type { AdminChoice, AdminFilterMeta, AdminModelMeta } from '#framework/admin-types'

/**
 * Django `list_filter` bar: one control per filter plus removable chips for the active ones.
 * The model is the list's `f.*` query params (`f.published`, `f.publishedAt__gte`, …).
 */
const props = defineProps<{ meta: AdminModelMeta }>()
const filters = defineModel<Record<string, string>>({ required: true })
const { t, locale } = useI18n()

const ALL = '__all'
const NULL = '__null'
const CUSTOM = 'custom'

// Labels for chips; relation/value filters fill this as their options load.
const optionLabels = reactive<Record<string, Record<string, string>>>({})
function rememberLabels(field: string, options: AdminChoice[]): void {
  optionLabels[field] = { ...optionLabels[field], ...Object.fromEntries(options.map(o => [String(o.value), o.label])) }
}
for (const filter of props.meta.listFilter) if (filter.options) rememberLabels(filter.field, filter.options)

function setParam(key: string, value: string | undefined): void {
  const next = { ...filters.value }
  if (value === undefined || value === '' || value === ALL) delete next[key]
  else next[key] = value
  filters.value = next
}

function exactModel(filter: AdminFilterMeta) {
  return computed<string>({
    get: () => filters.value[`f.${filter.field}`] ?? ALL,
    set: v => setParam(`f.${filter.field}`, v),
  })
}
const exactModels = Object.fromEntries(props.meta.listFilter.map(f => [f.field, exactModel(f)]))

function selectItems(filter: AdminFilterMeta, options: AdminChoice[]) {
  return [
    { label: t('knit.common.all'), value: ALL },
    ...options.map(o => ({ label: o.label, value: String(o.value) })),
    ...(filter.nullable ? [{ label: t('knit.common.empty'), value: NULL }] : []),
  ]
}

// ── `values` filters: distinct column values from the server ────────────────────────────
const valueOptions = reactive<Record<string, AdminChoice[]>>({})
onMounted(async () => {
  for (const filter of props.meta.listFilter.filter(f => f.type === 'values')) {
    try {
      const options = await $fetch<AdminChoice[]>(`/api/_admin/${props.meta.slug}/_values`, { query: { field: filter.field } })
      valueOptions[filter.field] = options
      rememberLabels(filter.field, options)
    }
    catch {
      valueOptions[filter.field] = []
    }
  }
})

// ── Date filters: presets or a custom range ─────────────────────────────────────────────
const pad = (n: number): string => String(n).padStart(2, '0')
const ymd = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

function presetRange(preset: string): { gte?: string, lte?: string } {
  const today = new Date()
  switch (preset) {
    case 'today':
      return { gte: ymd(today), lte: ymd(today) }
    case '7d':
      return { gte: ymd(new Date(today.getTime() - 6 * 86_400_000)), lte: ymd(today) }
    case 'month':
      return { gte: ymd(new Date(today.getFullYear(), today.getMonth(), 1)), lte: ymd(today) }
    case 'year':
      return { gte: ymd(new Date(today.getFullYear(), 0, 1)), lte: ymd(today) }
    default:
      return {}
  }
}
const DATE_PRESETS = computed(() => [
  { label: t('knit.admin.filters.anyDate'), value: ALL },
  { label: t('knit.admin.filters.today'), value: 'today' },
  { label: t('knit.admin.filters.past7Days'), value: '7d' },
  { label: t('knit.admin.filters.thisMonth'), value: 'month' },
  { label: t('knit.admin.filters.thisYear'), value: 'year' },
  { label: t('knit.admin.filters.customRange'), value: CUSTOM },
])

const customDate = reactive<Record<string, boolean>>({})

function datePreset(filter: AdminFilterMeta) {
  return computed<string>({
    get: () => {
      const gte = filters.value[`f.${filter.field}__gte`]
      const lte = filters.value[`f.${filter.field}__lte`]
      if (filters.value[`f.${filter.field}`] === NULL) return NULL
      if (!gte && !lte) return customDate[filter.field] ? CUSTOM : ALL
      const match = DATE_PRESETS.value.find(p => p.value !== ALL && p.value !== CUSTOM
        && presetRange(p.value).gte === gte && presetRange(p.value).lte === lte)
      return match && !customDate[filter.field] ? match.value : CUSTOM
    },
    set: (preset) => {
      customDate[filter.field] = preset === CUSTOM
      const next = { ...filters.value }
      delete next[`f.${filter.field}`]
      if (preset !== CUSTOM) {
        delete next[`f.${filter.field}__gte`]
        delete next[`f.${filter.field}__lte`]
      }
      if (preset === NULL) next[`f.${filter.field}`] = NULL
      const range = presetRange(preset)
      if (range.gte) next[`f.${filter.field}__gte`] = range.gte
      if (range.lte) next[`f.${filter.field}__lte`] = range.lte
      filters.value = next
    },
  })
}
const datePresets = Object.fromEntries(props.meta.listFilter.filter(f => f.type === 'date').map(f => [f.field, datePreset(f)]))

function dateItems(filter: AdminFilterMeta) {
  return filter.nullable ? [...DATE_PRESETS.value, { label: t('knit.admin.filters.noDate'), value: NULL }] : DATE_PRESETS.value
}

function rangeModel(field: string, bound: 'gte' | 'lte') {
  return computed<string>({
    get: () => filters.value[`f.${field}__${bound}`] ?? '',
    set: v => setParam(`f.${field}__${bound}`, v || undefined),
  })
}
const rangeModels = Object.fromEntries(props.meta.listFilter.filter(f => f.type === 'date').map(f => [f.field, {
  gte: rangeModel(f.field, 'gte'),
  lte: rangeModel(f.field, 'lte'),
}]))

// ── Active-filter chips ─────────────────────────────────────────────────────────────────
const filterByField = computed(() => new Map(props.meta.listFilter.map(f => [f.field, f])))
const formatDay = (value: string): string => new Date(`${value}T00:00:00`).toLocaleDateString(locale.value, { dateStyle: 'medium' })

interface Chip { key: string, label: string, keys: string[] }
const chips = computed<Chip[]>(() => {
  const result: Chip[] = []
  const seenDate = new Set<string>()
  for (const [key, value] of Object.entries(filters.value)) {
    const [field = '', lookup] = key.slice(2).split('__')
    const filter = filterByField.value.get(field)
    if (!filter) continue
    if (filter.type === 'date' && (lookup === 'gte' || lookup === 'lte')) {
      if (seenDate.has(field)) continue
      seenDate.add(field)
      const gte = filters.value[`f.${field}__gte`]
      const lte = filters.value[`f.${field}__lte`]
      const preset = DATE_PRESETS.value.find(p => presetRange(p.value).gte === gte && presetRange(p.value).lte === lte && p.value !== ALL)
      const text = preset && !customDate[field]
        ? preset.label
        : gte && lte ? `${formatDay(gte)} – ${formatDay(lte)}` : gte ? t('knit.admin.filters.from', { date: formatDay(gte) }) : t('knit.admin.filters.until', { date: formatDay(lte!) })
      result.push({ key: `${field}-range`, label: t('knit.admin.filters.chip', { field: filter.label, value: text }), keys: [`f.${field}__gte`, `f.${field}__lte`] })
      continue
    }
    if (lookup) continue // date-hierarchy parts have their own bar
    const text = value === NULL ? t('knit.common.empty') : filter.type === 'boolean' ? filter.options?.find(o => String(o.value) === value)?.label ?? value : optionLabels[field]?.[value] ?? value
    result.push({ key, label: t('knit.admin.filters.chip', { field: filter.label, value: text }), keys: [key] })
  }
  return result
})

function removeChip(chip: Chip): void {
  const next = { ...filters.value }
  for (const key of chip.keys) delete next[key]
  for (const key of chip.keys) {
    const field = key.slice(2).split('__')[0]
    if (field) customDate[field] = false
  }
  filters.value = next
}

function clearAll(): void {
  const next: Record<string, string> = {}
  // Keep date-hierarchy drill-down; it has its own reset.
  for (const [key, value] of Object.entries(filters.value)) {
    if (/__(year|month|day)$/.test(key)) next[key] = value
  }
  for (const field of Object.keys(customDate)) customDate[field] = false
  filters.value = next
}
</script>

<template>
  <div class="flex w-full flex-col gap-2 py-2">
    <div class="flex flex-wrap items-end gap-3">
      <div v-for="filter in meta.listFilter" :key="filter.field" class="flex flex-col gap-1">
        <span class="text-xs font-medium text-muted">{{ filter.label }}</span>

        <USelect
          v-if="filter.type === 'boolean' || filter.type === 'choices'"
          v-model="exactModels[filter.field]!.value"
          :items="selectItems(filter, filter.options ?? [])"
          value-key="value"
          size="sm"
          class="w-40"
          :aria-label="t('knit.admin.filters.filterBy', { field: filter.label })"
        />

        <USelect
          v-else-if="filter.type === 'values'"
          v-model="exactModels[filter.field]!.value"
          :items="selectItems(filter, valueOptions[filter.field] ?? [])"
          value-key="value"
          size="sm"
          class="w-40"
          :aria-label="t('knit.admin.filters.filterBy', { field: filter.label })"
        />

        <AdminRelationFilter
          v-else-if="filter.type === 'relation'"
          v-model="exactModels[filter.field]!.value"
          :filter="filter"
          @labels="rememberLabels(filter.field, $event)"
        />

        <div v-else-if="filter.type === 'date'" class="flex flex-wrap items-center gap-2">
          <USelect
            v-model="datePresets[filter.field]!.value"
            :items="dateItems(filter)"
            value-key="value"
            size="sm"
            class="w-40"
            :aria-label="t('knit.admin.filters.filterBy', { field: filter.label })"
          />
          <template v-if="datePresets[filter.field]!.value === 'custom'">
            <UInput v-model="rangeModels[filter.field]!.gte.value" type="date" size="sm" :aria-label="t('knit.admin.filters.rangeFrom', { field: filter.label })" />
            <span class="text-xs text-muted">{{ t('knit.admin.filters.to') }}</span>
            <UInput v-model="rangeModels[filter.field]!.lte.value" type="date" size="sm" :aria-label="t('knit.admin.filters.rangeTo', { field: filter.label })" />
          </template>
        </div>
      </div>
    </div>

    <div v-if="chips.length" class="flex flex-wrap items-center gap-1.5">
      <UButton
        v-for="chip in chips"
        :key="chip.key"
        :label="chip.label"
        trailing-icon="i-lucide-x"
        color="primary"
        variant="soft"
        size="xs"
        class="rounded-full"
        :aria-label="t('knit.admin.filters.remove', { name: chip.label })"
        @click="removeChip(chip)"
      />
      <UButton :label="t('knit.admin.filters.clearAll')" color="neutral" variant="link" size="xs" @click="clearAll" />
    </div>
  </div>
</template>
