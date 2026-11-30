<script setup lang="ts">
import type { AdminChoice, AdminFilterMeta } from '#framework/admin-types'

/** Foreign-key list filter: searchable options from the target model's `_choices`. */
const props = defineProps<{ filter: AdminFilterMeta }>()
const emit = defineEmits<{ labels: [AdminChoice[]] }>()
const model = defineModel<string>({ required: true })
const { t } = useI18n()

const ALL = '__all'
const NULL = '__null'

const searchTerm = ref('')
const choices = ref<AdminChoice[]>([])
const loading = ref(false)

const items = computed(() => [
  { label: t('knit.common.all'), value: ALL },
  ...choices.value.map(c => ({ label: c.label, value: String(c.value) })),
  ...(props.filter.nullable ? [{ label: t('knit.common.empty'), value: NULL }] : []),
])

async function load(): Promise<void> {
  if (!props.filter.relationModel) return
  loading.value = true
  try {
    const current = model.value !== ALL && model.value !== NULL ? model.value : undefined
    const result = await $fetch<AdminChoice[]>(`/api/_admin/${props.filter.relationModel}/_choices`, {
      query: { q: searchTerm.value || undefined, ids: current, limit: 25 },
    })
    // `ids` widens the match with OR; keep the selection even when it doesn't match the search.
    choices.value = result
    emit('labels', result)
  }
  catch {
    choices.value = []
  }
  finally {
    loading.value = false
  }
}

let timer: ReturnType<typeof setTimeout> | undefined
watch(searchTerm, () => {
  clearTimeout(timer)
  timer = setTimeout(load, 250)
})
onMounted(load)
</script>

<template>
  <USelectMenu
    v-model="model"
    v-model:search-term="searchTerm"
    :items="items"
    value-key="value"
    label-key="label"
    ignore-filter
    :loading="loading"
    size="sm"
    class="w-48"
    :aria-label="t('knit.admin.filters.filterBy', { field: filter.label })"
  />
</template>
