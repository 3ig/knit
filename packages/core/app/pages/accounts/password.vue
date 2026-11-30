<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { z } from 'zod'

definePageMeta({ layout: false, middleware: 'auth' })

const { t } = useI18n()
useHead({ title: () => t('knit.accounts.password.title') })

const { changePassword } = useAuth()

const fields = computed<AuthFormField[]>(() => [
  { name: 'current', type: 'password', label: t('knit.accounts.password.current'), autocomplete: 'current-password', required: true },
  { name: 'password', type: 'password', label: t('knit.accounts.password.new'), autocomplete: 'new-password', required: true, description: t('knit.common.minPassword', { count: 8 }) },
  { name: 'confirm', type: 'password', label: t('knit.accounts.password.confirm'), autocomplete: 'new-password', required: true },
  { name: 'revoke', type: 'checkbox', label: t('knit.accounts.password.revoke'), defaultValue: true },
])
const createSchema = () => z
  .object({
    current: z.string().min(1, t('knit.accounts.password.currentRequired')),
    password: z.string().min(8, t('knit.common.minPassword', { count: 8 })).max(128),
    confirm: z.string(),
    revoke: z.boolean().optional(),
  })
  .refine(v => v.password === v.confirm, { path: ['confirm'], message: t('knit.common.passwordsDontMatch') })
const schema = computed(createSchema)
type Schema = z.output<ReturnType<typeof createSchema>>

const done = ref(false)
const errorMessage = ref('')
const loading = ref(false)

async function onSubmit(event: FormSubmitEvent<Schema>): Promise<void> {
  errorMessage.value = ''
  loading.value = true
  try {
    const { error } = await changePassword(event.data.current, event.data.password, event.data.revoke ?? true)
    if (error) {
      errorMessage.value = error.message ?? t('knit.accounts.password.failed')
      return
    }
    done.value = true
  }
  finally {
    loading.value = false
  }
}
</script>

<template>
  <AccountsShell>
    <div v-if="done" class="flex flex-col items-center gap-3 text-center">
      <UIcon name="i-lucide-circle-check" class="size-10 text-success" />
      <h1 class="text-xl font-semibold text-highlighted">{{ t('knit.accounts.password.changed') }}</h1>
      <p class="text-sm text-muted">{{ t('knit.accounts.password.changedDescription') }}</p>
      <UButton to="/accounts/profile" :label="t('knit.accounts.password.backToProfile')" />
    </div>
    <UAuthForm
      v-else
      :schema="schema"
      :fields="fields"
      :loading="loading"
      icon="i-lucide-lock-keyhole"
      :title="t('knit.accounts.password.title')"
      :submit="{ label: t('knit.accounts.password.title'), block: true }"
      @submit="onSubmit"
    >
      <template #validation>
        <UAlert v-if="errorMessage" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="errorMessage" />
      </template>
    </UAuthForm>
    <template v-if="!done" #footer>
      <ULink to="/accounts/profile" class="font-medium text-primary">{{ t('knit.accounts.password.backToProfile') }}</ULink>
    </template>
  </AccountsShell>
</template>
