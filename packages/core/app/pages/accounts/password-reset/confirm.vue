<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { z } from 'zod'

definePageMeta({ layout: false })

const { t } = useI18n()
const route = useRoute()
// A user added in the admin without a password comes here from the welcome email (`?welcome=1`).
const titleKey = computed(() => route.query['welcome'] === '1' ? 'knit.accounts.resetConfirm.welcomeTitle' : 'knit.accounts.resetConfirm.title')
useHead({ title: () => t(titleKey.value) })

const { resetPassword } = useAuth()

const token = computed(() => (typeof route.query['token'] === 'string' ? route.query['token'] : ''))
const invalidLink = computed(() => !token.value || route.query['error'] === 'INVALID_TOKEN')

const fields = computed<AuthFormField[]>(() => [
  { name: 'password', type: 'password', label: t('knit.accounts.password.new'), autocomplete: 'new-password', required: true, description: t('knit.common.minPassword', { count: 8 }) },
  { name: 'confirm', type: 'password', label: t('knit.accounts.password.confirm'), autocomplete: 'new-password', required: true },
])
const createSchema = () => z
  .object({ password: z.string().min(8, t('knit.common.minPassword', { count: 8 })).max(128), confirm: z.string() })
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
    const { error } = await resetPassword(token.value, event.data.password)
    if (error) {
      errorMessage.value = error.code === 'INVALID_TOKEN'
        ? t('knit.accounts.resetConfirm.invalidToken')
        : (error.message ?? t('knit.accounts.resetConfirm.failed'))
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
      <h1 class="text-xl font-semibold text-highlighted">{{ t('knit.accounts.resetConfirm.changed') }}</h1>
      <p class="text-sm text-muted">{{ t('knit.accounts.resetConfirm.changedDescription') }}</p>
      <UButton to="/accounts/login" :label="t('knit.accounts.resetConfirm.signIn')" />
    </div>
    <div v-else-if="invalidLink" class="flex flex-col items-center gap-3 text-center">
      <UIcon name="i-lucide-link-2-off" class="size-10 text-error" />
      <h1 class="text-xl font-semibold text-highlighted">{{ t('knit.accounts.resetConfirm.invalidLink') }}</h1>
      <p class="text-sm text-muted">{{ t('knit.accounts.resetConfirm.invalidLinkDescription') }}</p>
      <UButton to="/accounts/password-reset" :label="t('knit.accounts.resetConfirm.requestNew')" />
    </div>
    <UAuthForm
      v-else
      :schema="schema"
      :fields="fields"
      :loading="loading"
      icon="i-lucide-lock-keyhole"
      :title="t(titleKey)"
      :submit="{ label: t('knit.accounts.resetConfirm.submit'), block: true }"
      @submit="onSubmit"
    >
      <template #validation>
        <UAlert v-if="errorMessage" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="errorMessage" />
      </template>
    </UAuthForm>
  </AccountsShell>
</template>
