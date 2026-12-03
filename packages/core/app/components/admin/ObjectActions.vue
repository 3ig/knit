<script setup lang="ts">
import type { AdminActionInput, AdminActionResponse, AdminColor, AdminObjectActionMeta } from '#knit/admin-types'

/** Change-form buttons for `objectActions`, with an input/confirmation modal when needed. */
const props = defineProps<{
  actions: AdminObjectActionMeta[]
  slug: string
  id: string
  /** Lay the buttons out in a row at their own width (beside other content) instead of full-width stacked. */
  inline?: boolean
}>()
const emit = defineEmits<{ done: [] }>()
const toast = useToast()
const { t } = useI18n()
const { actionMessage } = useAdminI18n()

const active = ref<AdminObjectActionMeta | null>(null)
const input = reactive<Record<string, unknown>>({})
const running = ref(false)
const modalError = ref('')
const form = useTemplateRef('form')

const open = computed({
  get: () => active.value !== null,
  set: (v) => {
    if (!v) active.value = null
  },
})

function start(action: AdminObjectActionMeta): void {
  modalError.value = ''
  for (const key of Object.keys(input)) delete input[key]
  for (const i of action.inputs) input[i.key] = i.type === 'boolean' ? false : ''
  if (action.inputs.length || action.confirm) active.value = action
  else void run(action)
}

// Optional component props are bound only when set, never as an explicit `undefined`.
const modalProps = computed<{ title?: string, description?: string }>(() => {
  const action = active.value
  if (!action) return {}
  return {
    title: action.label,
    ...(action.inputs.length && action.confirm !== undefined ? { description: action.confirm } : {}),
  }
})
const runColor = computed<{ color?: Exclude<AdminColor, 'neutral'> }>(() => {
  const color = active.value?.color
  if (color === undefined) return {}
  return { color: color === 'neutral' ? 'primary' : color }
})
function inputFieldProps(field: AdminActionInput): { required?: boolean, help?: string } {
  return {
    ...(field.required !== undefined ? { required: field.required } : {}),
    ...(field.help !== undefined ? { help: field.help } : {}),
  }
}
function placeholderProps(field: AdminActionInput): { placeholder?: string } {
  return field.placeholder !== undefined ? { placeholder: field.placeholder } : {}
}

async function run(action: AdminObjectActionMeta): Promise<void> {
  running.value = true
  modalError.value = ''
  form.value?.clear()
  try {
    const body: Record<string, unknown> = {}
    for (const i of action.inputs) {
      const value = input[i.key]
      // `datetime-local` is local time; send an ISO instant.
      body[i.key] = i.type === 'datetime' && typeof value === 'string' && value ? new Date(value).toISOString() : value
    }
    const url: string = `/api/_admin/${props.slug}/${encodeURIComponent(props.id)}/_object_actions/${action.name}`
    const result = await $fetch<AdminActionResponse>(url, { method: 'POST', body: { input: body } })
    active.value = null
    toast.add({ title: actionMessage(props.slug, 'objectActions', action.name, result), color: 'success', icon: action.icon ?? 'i-lucide-circle-check' })
    if (result.redirect) {
      // Full navigation: the action may have changed the session (e.g. impersonation).
      await navigateTo(result.redirect, { external: true })
      return
    }
    emit('done')
  }
  catch (error) {
    const { issues, message } = adminParseError(error)
    const fieldIssues = issues.filter(i => i.path)
    if (fieldIssues.length && active.value) form.value?.setErrors(fieldIssues.map(i => ({ name: i.path, message: i.message })))
    else if (active.value) modalError.value = message
    else toast.add({ title: t('knit.admin.objectActions.failed', { action: action.label }), description: message, color: 'error', icon: 'i-lucide-circle-alert' })
  }
  finally {
    running.value = false
  }
}
</script>

<template>
  <div :class="inline ? 'flex flex-wrap gap-2' : 'space-y-2'">
    <UButton
      v-for="action in actions"
      :key="action.name"
      type="button"
      :icon="action.icon"
      :label="action.label"
      :color="action.color"
      :variant="inline ? 'outline' : 'soft'"
      :size="inline ? 'sm' : 'md'"
      :block="!inline"
      :class="inline ? undefined : 'justify-start'"
      :loading="running && active === null"
      @click="start(action)"
    />

    <UModal
      v-model:open="open"
      v-bind="modalProps"
      :ui="{ footer: 'justify-end' }"
    >
      <template #body>
        <UForm
          v-if="active?.inputs.length"
          ref="form"
          :state="input"
          class="space-y-4"
          @submit="active && run(active)"
        >
          <UAlert v-if="modalError" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="modalError" />
          <UFormField
            v-for="field in active.inputs"
            :key="field.key"
            :name="field.key"
            :label="field.label"
            v-bind="inputFieldProps(field)"
          >
            <USwitch v-if="field.type === 'boolean'" :model-value="Boolean(input[field.key])" @update:model-value="input[field.key] = $event" />
            <UTextarea
              v-else-if="field.type === 'textarea'"
              :model-value="String(input[field.key] ?? '')"
              v-bind="placeholderProps(field)"
              :rows="3"
              autoresize
              class="w-full"
              @update:model-value="input[field.key] = $event"
            />
            <UInput
              v-else
              :model-value="String(input[field.key] ?? '')"
              :type="field.type === 'datetime' ? 'datetime-local' : field.type === 'password' ? 'password' : field.type === 'number' ? 'number' : 'text'"
              v-bind="{ ...placeholderProps(field), ...(field.type === 'password' ? { autocomplete: 'new-password' } : {}) }"
              class="w-full"
              @update:model-value="input[field.key] = $event"
            />
          </UFormField>
          <button type="submit" class="hidden" aria-hidden="true" tabindex="-1" />
        </UForm>
        <template v-else>
          <UAlert v-if="modalError" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="modalError" class="mb-3" />
          <p class="text-sm text-default">{{ active?.confirm }}</p>
        </template>
      </template>
      <template #footer="{ close }">
        <UButton color="neutral" variant="ghost" :label="t('knit.common.cancel')" @click="close" />
        <UButton
          v-bind="runColor"
          :icon="active?.icon"
          :label="active?.label ?? t('knit.common.run')"
          :loading="running"
          @click="active?.inputs.length ? form?.submit() : active && run(active)"
        />
      </template>
    </UModal>
  </div>
</template>
