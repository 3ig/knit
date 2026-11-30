<script setup lang="ts">
import type { AdminFieldMeta, AdminRow } from '#framework/admin-types'

/** Django `list_editable`: a cell that saves itself with `PATCH /api/_admin/:model/:id`. */
const props = defineProps<{
  field: AdminFieldMeta
  value: unknown
  slug: string
  id: string | number
  rowLabel: string
}>()
const emit = defineEmits<{ saved: [AdminRow] }>()
const toast = useToast()
const { t } = useI18n()

const local = ref<unknown>(props.value)
watch(() => props.value, (v) => { local.value = v })
const saving = ref(false)

async function save(value: unknown): Promise<void> {
  if (JSON.stringify(value ?? null) === JSON.stringify(props.value ?? null)) return
  saving.value = true
  try {
    const url: string = `/api/_admin/${props.slug}/${encodeURIComponent(String(props.id))}`
    const row = await $fetch<AdminRow>(url, { method: 'PATCH', body: { [props.field.key]: value } })
    emit('saved', row)
    toast.add({ title: t('knit.admin.fields.updated', { field: props.field.label }), description: props.rowLabel, color: 'success', icon: 'i-lucide-circle-check', duration: 2000 })
  }
  catch (error) {
    local.value = props.value
    const { issues, message } = adminParseError(error)
    toast.add({ title: t('knit.admin.fields.updateFailed', { field: props.field.label }), description: issues[0]?.message ?? message, color: 'error', icon: 'i-lucide-circle-alert' })
  }
  finally {
    saving.value = false
  }
}

const bool = computed<boolean>({
  get: () => Boolean(local.value),
  set: (v) => {
    local.value = v
    void save(v)
  },
})

const text = computed<string>({
  get: () => (local.value === null || local.value === undefined ? '' : String(local.value)),
  set: (v) => { local.value = v },
})

const num = computed<number | null>({
  get: () => (typeof local.value === 'number' ? local.value : local.value ? Number(local.value) : null),
  set: (v) => { local.value = v ?? null },
})

function commitText(): void {
  const v = local.value
  void save(v === '' && props.field.nullable ? null : v)
}

const select = computed<string>({
  get: () => (local.value === null || local.value === undefined ? '' : String(local.value)),
  set: (v) => {
    local.value = v
    void save(v)
  },
})
</script>

<template>
  <USwitch
    v-if="field.widget === 'boolean'"
    v-model="bool"
    :loading="saving"
    size="sm"
    :aria-label="t('knit.admin.fields.forRow', { field: field.label, name: rowLabel })"
  />
  <USelect
    v-else-if="field.widget === 'select'"
    v-model="select"
    :items="field.enumValues ?? []"
    size="sm"
    class="w-full min-w-28"
    :aria-label="t('knit.admin.fields.forRow', { field: field.label, name: rowLabel })"
  />
  <UInputNumber
    v-else-if="field.widget === 'number'"
    v-model="num"
    size="sm"
    class="w-full min-w-24"
    :aria-label="t('knit.admin.fields.forRow', { field: field.label, name: rowLabel })"
    @blur="commitText"
    @keydown.enter="commitText"
  />
  <UInput
    v-else
    v-model="text"
    size="sm"
    :maxlength="field.maxLength"
    :loading="saving"
    class="w-full min-w-28"
    :aria-label="t('knit.admin.fields.forRow', { field: field.label, name: rowLabel })"
    @blur="commitText"
    @keydown.enter="commitText"
  />
</template>
