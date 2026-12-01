<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { z } from 'zod'

// The second sign-in step: the password was right, and the account uses two-factor authentication.
definePageMeta({ layout: false, middleware: 'guest' })

const { t } = useI18n()
useHead({ title: () => t('knit.accounts.twoFactor.title') })

const route = useRoute()
const config = useAccountsConfig()
const { verifyTotp, verifyBackupCode } = useAuth()

const useBackup = ref(false)
const errorMessage = ref('')
const loading = ref(false)

const fields = computed<AuthFormField[]>(() => [
  useBackup.value
    ? { name: 'code', type: 'text', label: t('knit.accounts.twoFactor.backupCode'), autocomplete: 'off', required: true, autofocus: true }
    : { name: 'code', type: 'text', label: t('knit.accounts.twoFactor.code'), placeholder: '123456', autocomplete: 'one-time-code', inputmode: 'numeric', required: true, autofocus: true },
  { name: 'trust', type: 'checkbox', label: t('knit.accounts.twoFactor.trustDevice'), defaultValue: false },
])

const createSchema = () => z.object({
  code: z.string().trim().min(1, t('knit.accounts.twoFactor.codeRequired')),
  trust: z.boolean().optional(),
})
const schema = computed(createSchema)
type Schema = z.output<ReturnType<typeof createSchema>>

async function onSubmit(event: FormSubmitEvent<Schema>): Promise<void> {
  errorMessage.value = ''
  loading.value = true
  try {
    const code = event.data.code.replace(/\s+/g, '')
    const { error } = useBackup.value
      ? await verifyBackupCode(code, event.data.trust ?? false)
      : await verifyTotp(code, event.data.trust ?? false)
    if (error) {
      // An expired or missing two-factor cookie means starting over with the password.
      errorMessage.value = error.code === 'INVALID_TWO_FACTOR_COOKIE' ? t('knit.accounts.twoFactor.expired') : (error.message ?? t('knit.accounts.twoFactor.invalid'))
      return
    }
    await navigateTo(accountsSafeRedirect(route.query['redirect'], config.value.loginRedirect))
  }
  finally {
    loading.value = false
  }
}
</script>

<template>
  <AccountsShell>
    <UAuthForm
      :key="useBackup ? 'backup' : 'app'"
      :schema="schema"
      :fields="fields"
      :loading="loading"
      icon="i-lucide-shield-check"
      :title="t('knit.accounts.twoFactor.title')"
      :description="useBackup ? t('knit.accounts.twoFactor.backupDescription') : t('knit.accounts.twoFactor.description')"
      :submit="{ label: t('knit.accounts.twoFactor.verify'), block: true }"
      @submit="onSubmit"
    >
      <template #validation>
        <UAlert v-if="errorMessage" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="errorMessage" />
      </template>
      <template #footer>
        <div class="flex flex-col items-center gap-1">
          <UButton
            :label="useBackup ? t('knit.accounts.twoFactor.useApp') : t('knit.accounts.twoFactor.useBackupCode')"
            variant="link"
            size="sm"
            @click="useBackup = !useBackup; errorMessage = ''"
          />
          <ULink to="/accounts/login" class="text-sm text-muted">{{ t('knit.accounts.twoFactor.backToSignIn') }}</ULink>
        </div>
      </template>
    </UAuthForm>
  </AccountsShell>
</template>
