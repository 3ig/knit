<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { z } from 'zod'

definePageMeta({ layout: false, middleware: 'guest' })

const { t } = useI18n()
useHead({ title: () => t('knit.accounts.login.title') })

const route = useRoute()
const config = useAccountsConfig()
const { signIn, signInWithPasskey, sendVerificationEmail } = useAuth()
const { data: signInOptions } = await useSignInOptions()
const redirectTo = computed(() => accountsSafeRedirect(route.query['redirect'], config.value.loginRedirect))

const fields = computed<AuthFormField[]>(() => [
  { name: 'email', type: 'email', label: t('knit.common.email'), placeholder: t('knit.common.emailPlaceholder'), autocomplete: 'username', required: true },
  { name: 'password', type: 'password', label: t('knit.common.password'), autocomplete: 'current-password', required: true },
  { name: 'remember', type: 'checkbox', label: t('knit.accounts.login.remember'), defaultValue: true },
])

const createSchema = () => z.object({
  email: z.email(t('knit.common.invalidEmail')),
  password: z.string().min(1, t('knit.accounts.login.passwordRequired')),
  remember: z.boolean().optional(),
})
const schema = computed(createSchema)
type Schema = z.output<ReturnType<typeof createSchema>>

// A provider sign-in that failed comes back with `?error=<code>`.
// `unable_to_create_session`: a staff member signing in with a provider while two-factor is required for staff.
const errorMessage = ref(typeof route.query['error'] === 'string'
  ? t(route.query['error'] === 'unable_to_create_session' ? 'knit.accounts.providers.staffUseCode' : 'knit.accounts.providers.failed')
  : '')
const unverifiedEmail = ref('')
const resent = ref(false)
const loading = ref(false)

async function onSubmit(event: FormSubmitEvent<Schema>): Promise<void> {
  errorMessage.value = ''
  unverifiedEmail.value = ''
  loading.value = true
  try {
    const { error, twoFactorRequired } = await signIn(event.data.email, event.data.password, {
      rememberMe: event.data.remember ?? true,
      redirectTo: redirectTo.value,
    })
    if (error) {
      if (error.code === 'EMAIL_NOT_VERIFIED') unverifiedEmail.value = event.data.email
      errorMessage.value = error.message ?? t('knit.accounts.login.invalid')
      return
    }
    // Two-factor accounts are on their way to /accounts/two-factor.
    if (twoFactorRequired) return
    await navigateTo(redirectTo.value)
  }
  finally {
    loading.value = false
  }
}

async function passkey(): Promise<void> {
  errorMessage.value = ''
  const { error } = await signInWithPasskey()
  if (error) {
    errorMessage.value = error.message ?? t('knit.accounts.passkey.failed')
    return
  }
  await navigateTo(redirectTo.value)
}

const providers = useSignInButtons(signInOptions, redirectTo, passkey)

async function resend(): Promise<void> {
  const { error } = await sendVerificationEmail(unverifiedEmail.value)
  if (error) errorMessage.value = error.message ?? t('knit.accounts.login.sendFailed')
  else resent.value = true
}
</script>

<template>
  <AccountsShell>
    <UAuthForm
      :schema="schema"
      :fields="fields"
      :providers="providers"
      :separator="t('knit.accounts.providers.or')"
      :loading="loading"
      icon="i-lucide-log-in"
      :title="t('knit.accounts.login.title')"
      :submit="{ label: t('knit.accounts.login.title'), block: true }"
      @submit="onSubmit"
    >
      <template v-if="config.allowSignup" #description>
        <i18n-t keypath="knit.accounts.login.noAccount" scope="global">
          <template #link>
            <ULink :to="route.query['redirect'] ? { path: '/accounts/signup', query: { redirect: redirectTo } } : '/accounts/signup'" class="font-medium text-primary">{{ t('knit.accounts.login.createOne') }}</ULink>
          </template>
        </i18n-t>
      </template>
      <template #password-hint>
        <ULink to="/accounts/password-reset" class="text-primary font-medium" tabindex="-1">{{ t('knit.accounts.login.forgot') }}</ULink>
      </template>
      <template #validation>
        <UAlert v-if="errorMessage" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="errorMessage">
          <template v-if="unverifiedEmail" #description>
            <span v-if="resent">{{ t('knit.accounts.login.resent') }}</span>
            <UButton v-else :label="t('knit.accounts.login.resend')" variant="link" color="error" class="p-0" @click="resend" />
          </template>
        </UAlert>
      </template>
    </UAuthForm>
  </AccountsShell>
</template>
