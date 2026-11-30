<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { z } from 'zod'

definePageMeta({ layout: false, middleware: 'guest' })
useHead({ title: 'Create an account' })

const route = useRoute()
const config = useAccountsConfig()
const { signUp, loggedIn } = useAuth()

if (!config.value.allowSignup) {
  throw createError({ statusCode: 404, statusMessage: 'Sign-up is disabled' })
}

const fields: AuthFormField[] = [
  { name: 'name', type: 'text', label: 'Name', autocomplete: 'name', required: true },
  { name: 'email', type: 'email', label: 'Email', placeholder: 'you@example.com', autocomplete: 'email', required: true },
  { name: 'password', type: 'password', label: 'Password', autocomplete: 'new-password', required: true, description: 'At least 8 characters.' },
  { name: 'confirm', type: 'password', label: 'Confirm password', autocomplete: 'new-password', required: true },
]

const schema = z
  .object({
    name: z.string().trim().min(1, 'Enter your name.').max(120),
    email: z.email('Enter a valid email address.'),
    password: z.string().min(8, 'At least 8 characters.').max(128),
    confirm: z.string(),
  })
  .refine(v => v.password === v.confirm, { path: ['confirm'], message: 'Passwords don’t match.' })
type Schema = z.output<typeof schema>

const errorMessage = ref('')
const sentTo = ref('')
const loading = ref(false)

async function onSubmit(event: FormSubmitEvent<Schema>): Promise<void> {
  errorMessage.value = ''
  loading.value = true
  try {
    const { error } = await signUp(event.data.name, event.data.email, event.data.password)
    if (error) {
      errorMessage.value = error.message ?? 'Could not create the account.'
      return
    }
    // Signed in straight away unless the site requires a verified email first.
    if (loggedIn.value) {
      await navigateTo({
        path: accountsSafeRedirect(route.query.redirect, config.value.loginRedirect),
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
      <h1 class="text-xl font-semibold text-highlighted">Check your email</h1>
      <p class="text-sm text-muted">
        We sent a verification link to <span class="font-medium text-default">{{ sentTo }}</span>.
        Open it to activate your account.
      </p>
      <UButton to="/accounts/login" label="Back to sign in" variant="subtle" />
    </div>
    <UAuthForm
      v-else
      :schema="schema"
      :fields="fields"
      :loading="loading"
      icon="i-lucide-user-plus"
      title="Create an account"
      :submit="{ label: 'Create account', block: true }"
      @submit="onSubmit"
    >
      <template #description>
        Already registered? <ULink to="/accounts/login" class="font-medium text-primary">Sign in</ULink>.
      </template>
      <template #validation>
        <UAlert v-if="errorMessage" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="errorMessage" />
      </template>
    </UAuthForm>
  </AccountsShell>
</template>
