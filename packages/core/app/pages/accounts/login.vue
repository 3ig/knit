<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { z } from 'zod'

definePageMeta({ layout: false, middleware: 'guest' })
useHead({ title: 'Sign in' })

const route = useRoute()
const config = useAccountsConfig()
const { signIn, sendVerificationEmail } = useAuth()

const fields: AuthFormField[] = [
  { name: 'email', type: 'email', label: 'Email', placeholder: 'you@example.com', autocomplete: 'username', required: true },
  { name: 'password', type: 'password', label: 'Password', autocomplete: 'current-password', required: true },
  { name: 'remember', type: 'checkbox', label: 'Keep me signed in', defaultValue: true },
]

const schema = z.object({
  email: z.email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
  remember: z.boolean().optional(),
})
type Schema = z.output<typeof schema>

const errorMessage = ref('')
const unverifiedEmail = ref('')
const resent = ref(false)
const loading = ref(false)

async function onSubmit(event: FormSubmitEvent<Schema>): Promise<void> {
  errorMessage.value = ''
  unverifiedEmail.value = ''
  loading.value = true
  try {
    const { error } = await signIn(event.data.email, event.data.password, { rememberMe: event.data.remember ?? true })
    if (error) {
      if (error.code === 'EMAIL_NOT_VERIFIED') unverifiedEmail.value = event.data.email
      errorMessage.value = error.message ?? 'Invalid email or password.'
      return
    }
    await navigateTo(accountsSafeRedirect(route.query.redirect, config.value.loginRedirect))
  }
  finally {
    loading.value = false
  }
}

async function resend(): Promise<void> {
  const { error } = await sendVerificationEmail(unverifiedEmail.value)
  if (error) errorMessage.value = error.message ?? 'Could not send the email.'
  else resent.value = true
}
</script>

<template>
  <AccountsShell>
    <UAuthForm
      :schema="schema"
      :fields="fields"
      :loading="loading"
      icon="i-lucide-log-in"
      title="Sign in"
      :submit="{ label: 'Sign in', block: true }"
      @submit="onSubmit"
    >
      <template v-if="config.allowSignup" #description>
        No account yet? <ULink to="/accounts/signup" class="font-medium text-primary">Create one</ULink>.
      </template>
      <template #password-hint>
        <ULink to="/accounts/password-reset" class="text-primary font-medium" tabindex="-1">Forgot password?</ULink>
      </template>
      <template #validation>
        <UAlert v-if="errorMessage" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="errorMessage">
          <template v-if="unverifiedEmail" #description>
            <span v-if="resent">A new verification link is on its way.</span>
            <UButton v-else label="Resend verification email" variant="link" color="error" class="p-0" @click="resend" />
          </template>
        </UAlert>
      </template>
    </UAuthForm>
  </AccountsShell>
</template>
