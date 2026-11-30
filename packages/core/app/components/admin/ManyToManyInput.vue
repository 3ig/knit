<script setup lang="ts">
import type { AdminChoice, AdminManyToManyMeta } from '#framework/admin-types'

/** Many-to-many picker (Django: `filter_horizontal`): searchable multi-select over the target's `_choices`. */
const props = defineProps<{
  relation: AdminManyToManyMeta
  disabled?: boolean
}>()
const model = defineModel<(string | number)[]>({ required: true })
const { t, n } = useI18n()

const searchTerm = ref('')
const loading = ref(false)
const results = ref<AdminChoice[]>([])
// Labels of selected ids survive searches that don't include them.
const known = ref(new Map<string, AdminChoice>())

const items = computed<AdminChoice[]>(() => {
  const byValue = new Map(results.value.map(c => [String(c.value), c]))
  for (const id of model.value) {
    const choice = known.value.get(String(id))
    if (choice && !byValue.has(String(id))) byValue.set(String(id), choice)
  }
  return [...byValue.values()]
})

const selectedChoices = computed(() => model.value.map(id => known.value.get(String(id)) ?? { value: id, label: String(id) }))

async function load(includeSelected = false): Promise<void> {
  loading.value = true
  try {
    const found = await $fetch<AdminChoice[]>(`/api/_admin/${props.relation.target}/_choices`, {
      query: { q: searchTerm.value || undefined, limit: 50 },
    })
    let selected: AdminChoice[] = []
    if (includeSelected && model.value.length) {
      selected = await $fetch<AdminChoice[]>(`/api/_admin/${props.relation.target}/_choices`, {
        query: { ids: model.value.join(','), limit: 200 },
      })
    }
    for (const c of [...found, ...selected]) known.value.set(String(c.value), c)
    results.value = found
  }
  finally {
    loading.value = false
  }
}

let timer: ReturnType<typeof setTimeout> | undefined
watch(searchTerm, () => {
  clearTimeout(timer)
  timer = setTimeout(() => load(), 250)
})
onMounted(() => load(true))

function remove(id: string | number): void {
  model.value = model.value.filter(v => String(v) !== String(id))
}
</script>

<template>
  <div class="space-y-2">
    <USelectMenu
      v-model="model"
      v-model:search-term="searchTerm"
      :items="items"
      value-key="value"
      label-key="label"
      multiple
      ignore-filter
      :loading="loading"
      :disabled="disabled"
      :placeholder="t('knit.admin.manyToMany.add', { label: relation.label })"
      class="w-full"
    >
      <template #default>
        <span class="truncate text-muted">
          {{ model.length ? t('knit.admin.manyToMany.addMore', { count: n(model.length) }, model.length) : t('knit.admin.manyToMany.add', { label: relation.label }) }}
        </span>
      </template>
    </USelectMenu>
    <div v-if="selectedChoices.length" class="flex flex-wrap gap-1.5">
      <UBadge
        v-for="choice in selectedChoices"
        :key="String(choice.value)"
        color="neutral"
        variant="subtle"
        class="gap-1 pe-1"
      >
        {{ choice.label }}
        <UButton
          v-if="!disabled"
          type="button"
          icon="i-lucide-x"
          color="neutral"
          variant="link"
          size="xs"
          class="p-0"
          :aria-label="t('knit.admin.manyToMany.remove', { name: choice.label })"
          @click="remove(choice.value)"
        />
      </UBadge>
    </div>
  </div>
</template>
