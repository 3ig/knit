<script setup lang="ts">
/**
 * Admin form input: the shared <KnitFieldInput> wired to the admin's `_choices` endpoints.
 * One component renders every widget for both the admin and public <KnitModelForm>s.
 */
import type { AdminFieldMeta } from '#framework/admin-types'

const props = defineProps<{
  field: AdminFieldMeta
  disabled?: boolean
}>()

const model = defineModel<unknown>()

// Relations to unregistered models have no options endpoint and fall back to a plain id input.
const choicesUrl = computed(() =>
  props.field.relation?.model ? `/api/_admin/${props.field.relation.model}/_choices` : undefined,
)
</script>

<template>
  <KnitFieldInput v-model="model" :field="field" :choices-url="choicesUrl" :disabled="disabled" />
</template>
