<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { z } from 'zod'

definePageMeta({ layout: false })
useHead({ title: 'Reset your password' })

const { requestPasswordReset, user } = useAuth()

const fields: AuthFormField[] = [
  {
    name: 'email',
    type: 'email',
    label: 'Email',
    placeholder: 'you@example.com',
    autocomplete: 'email',
    required: true,
    defaultValue: user.value?.email,
  },
]
const schema = z.object({ email: z.email('Enter a valid email address.') })
type Schema = z.output<typeof schema>

const sentTo = ref('')
const errorMessage = ref('')
const loading = ref(false)

async function onSubmit(event: FormSubmitEvent<Schema>): Promise<void> {
  errorMessage.value = ''
  loading.value = true
  try {
    const { error } = await requestPasswordReset(event.data.email)
    if (error) {
      errorMessage.value = error.message ?? 'Could not send the email. Try again later.'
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
        If an account exists for <span class="font-medium text-default">{{ sentTo }}</span>, we sent a link to
        choose a new password. It expires in one hour.
      </p>
      <UButton to="/accounts/login" label="Back to sign in" variant="subtle" />
    </div>
    <UAuthForm
      v-else
      :schema="schema"
      :fields="fields"
      :loading="loading"
      icon="i-lucide-key-round"
      title="Forgot your password?"
      description="Enter your email and we’ll send you a link to choose a new one."
      :submit="{ label: 'Send reset link', block: true }"
      @submit="onSubmit"
    >
      <template #validation>
        <UAlert v-if="errorMessage" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="errorMessage" />
      </template>
    </UAuthForm>
    <template v-if="!sentTo" #footer>
      <ULink to="/accounts/login" class="font-medium text-primary">Back to sign in</ULink>
    </template>
  </AccountsShell>
</template>
