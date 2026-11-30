<script setup lang="ts">
import type { AdminChoice, AdminFieldMeta } from '#framework/admin-types'

const props = defineProps<{
  field: AdminFieldMeta
  disabled?: boolean
}>()

const model = defineModel<unknown>()

const text = computed<string>({
  get: () => (model.value === null || model.value === undefined ? '' : String(model.value)),
  set: (v) => { model.value = v },
})

const num = computed<number | null>({
  get: () => (typeof model.value === 'number' ? model.value : model.value ? Number(model.value) : null),
  set: (v) => { model.value = v ?? null },
})

const bool = computed<boolean>({
  get: () => Boolean(model.value),
  set: (v) => { model.value = v },
})

// Foreign keys: remote, searchable options from the referenced model's `_choices` endpoint.
const target = computed(() => props.field.relation?.model ?? null)
const searchTerm = ref('')
const choices = ref<AdminChoice[]>([])
const loadingChoices = ref(false)

const relationValue = computed<string | number | undefined>({
  get: () => (model.value === null || model.value === undefined || model.value === '' ? undefined : model.value as string | number),
  set: (v) => { model.value = v ?? null },
})

async function loadChoices(): Promise<void> {
  if (!target.value) return
  loadingChoices.value = true
  try {
    const current = relationValue.value
    choices.value = await $fetch<AdminChoice[]>(`/api/_admin/${target.value}/_choices`, {
      query: { q: searchTerm.value || undefined, ids: current === undefined ? undefined : String(current) },
    })
  }
  finally {
    loadingChoices.value = false
  }
}

let timer: ReturnType<typeof setTimeout> | undefined
watch(searchTerm, () => {
  clearTimeout(timer)
  timer = setTimeout(loadChoices, 250)
})

onMounted(() => {
  if (props.field.widget === 'relation') void loadChoices()
})
</script>

<template>
  <USwitch v-if="field.widget === 'boolean'" v-model="bool" :disabled="disabled" />

  <UInputNumber
    v-else-if="field.widget === 'number' || (field.widget === 'relation' && !target)"
    v-model="num"
    :disabled="disabled"
    class="w-full"
  />

  <USelectMenu
    v-else-if="field.widget === 'relation'"
    v-model="relationValue"
    v-model:search-term="searchTerm"
    :items="choices"
    value-key="value"
    label-key="label"
    ignore-filter
    :loading="loadingChoices"
    :disabled="disabled"
    :clear="field.nullable"
    :placeholder="`Select ${field.label.toLowerCase()}…`"
    class="w-full"
  />

  <USelect
    v-else-if="field.widget === 'select'"
    v-model="text"
    :items="field.enumValues ?? []"
    :disabled="disabled"
    class="w-full"
  />

  <UTextarea
    v-else-if="field.widget === 'textarea' || field.widget === 'json'"
    v-model="text"
    :disabled="disabled"
    :rows="field.widget === 'json' ? 8 : 5"
    autoresize
    :class="['w-full', field.widget === 'json' ? 'font-mono' : '']"
  />

  <UInput
    v-else-if="field.widget === 'datetime'"
    v-model="text"
    type="datetime-local"
    :disabled="disabled"
    class="w-full"
  />

  <UInput v-else-if="field.widget === 'date'" v-model="text" type="date" :disabled="disabled" class="w-full" />

  <UInput v-else v-model="text" :maxlength="field.maxLength" :disabled="disabled" class="w-full" />
</template>
