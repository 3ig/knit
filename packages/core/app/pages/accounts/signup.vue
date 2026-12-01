<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { z } from 'zod'

definePageMeta({ layout: false, middleware: 'guest' })

const { t } = useI18n()
useHead({ title: () => t('knit.accounts.signup.title') })

const route = useRoute()
const config = useAccountsConfig()
const { signUp, loggedIn } = useAuth()

if (!config.value.allowSignup) {
  throw createError({ statusCode: 404, statusMessage: t('knit.accounts.signup.disabled') })
}

const { data: signInOptions } = await useSignInOptions()
// Signing up with a provider creates the account on the way back (passkeys need an account first).
const providers = useSignInButtons(signInOptions, () => accountsSafeRedirect(route.query['redirect'], config.value.loginRedirect))

const fields = computed<AuthFormField[]>(() => [
  { name: 'name', type: 'text', label: t('knit.common.name'), autocomplete: 'name', required: true },
  { name: 'email', type: 'email', label: t('knit.common.email'), placeholder: t('knit.common.emailPlaceholder'), autocomplete: 'email', required: true },
  { name: 'password', type: 'password', label: t('knit.common.password'), autocomplete: 'new-password', required: true, description: t('knit.common.minPassword', { count: 8 }) },
  { name: 'confirm', type: 'password', label: t('knit.setup.confirmPassword'), autocomplete: 'new-password', required: true },
])

const createSchema = () => z
  .object({
    name: z.string().trim().min(1, t('knit.accounts.signup.nameRequired')).max(120),
    email: z.email(t('knit.common.invalidEmail')),
    password: z.string().min(8, t('knit.common.minPassword', { count: 8 })).max(128),
    confirm: z.string(),
  })
  .refine(v => v.password === v.confirm, { path: ['confirm'], message: t('knit.common.passwordsDontMatch') })
const schema = computed(createSchema)
type Schema = z.output<ReturnType<typeof createSchema>>

const errorMessage = ref('')
const sentTo = ref('')
const loading = ref(false)

async function onSubmit(event: FormSubmitEvent<Schema>): Promise<void> {
  errorMessage.value = ''
  loading.value = true
  try {
    const { error } = await signUp(event.data.name, event.data.email, event.data.password)
    if (error) {
      errorMessage.value = error.message ?? t('knit.accounts.signup.failed')
      return
    }
    // Signed in straight away unless the site requires a verified email first.
    if (loggedIn.value) {
      await navigateTo({
        path: accountsSafeRedirect(route.query['redirect'], config.value.loginRedirect),
        query: { welcome: '1' },
      })
      return
    }
    sentTo.value = event.data.email
  }
  finally {
    loading.value = false
  }
}
</script>

<template>
  <AccountsShell>
    <div v-if="sentTo" class="flex flex-col items-center gap-3 text-center">
      <UIcon name="i-lucide-mail-check" class="size-10 text-primary" />
      <h1 class="text-xl font-semibold text-highlighted">{{ t('knit.accounts.signup.checkEmail') }}</h1>
      <i18n-t keypath="knit.accounts.signup.sentTo" tag="p" scope="global" class="text-sm text-muted">
        <template #email>
          <span class="font-medium text-default">{{ sentTo }}</span>
        </template>
      </i18n-t>
      <UButton to="/accounts/login" :label="t('knit.accounts.signup.backToSignIn')" variant="subtle" />
    </div>
    <UAuthForm
      v-else
      :schema="schema"
      :fields="fields"
      :providers="providers"
      :separator="t('knit.accounts.providers.or')"
      :loading="loading"
      icon="i-lucide-user-plus"
      :title="t('knit.accounts.signup.title')"
      :submit="{ label: t('knit.accounts.signup.submit'), block: true }"
      @submit="onSubmit"
    >
      <template #description>
        <i18n-t keypath="knit.accounts.signup.alreadyRegistered" scope="global">
          <template #link>
            <ULink to="/accounts/login" class="font-medium text-primary">{{ t('knit.accounts.signup.signIn') }}</ULink>
          </template>
        </i18n-t>
      </template>
      <template #validation>
        <UAlert v-if="errorMessage" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="errorMessage" />
      </template>
    </UAuthForm>
  </AccountsShell>
</template>
