<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { z } from 'zod'

definePageMeta({ layout: false })
useHead({ title: 'Choose a new password' })

const route = useRoute()
const { resetPassword } = useAuth()

const token = computed(() => (typeof route.query.token === 'string' ? route.query.token : ''))
const invalidLink = computed(() => !token.value || route.query.error === 'INVALID_TOKEN')

const fields: AuthFormField[] = [
  { name: 'password', type: 'password', label: 'New password', autocomplete: 'new-password', required: true, description: 'At least 8 characters.' },
  { name: 'confirm', type: 'password', label: 'Confirm new password', autocomplete: 'new-password', required: true },
]
const schema = z
  .object({ password: z.string().min(8, 'At least 8 characters.').max(128), confirm: z.string() })
  .refine(v => v.password === v.confirm, { path: ['confirm'], message: 'Passwords don’t match.' })
type Schema = z.output<typeof schema>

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
        ? 'This link is invalid or has expired. Request a new one.'
        : (error.message ?? 'Could not reset the password.')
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
      <h1 class="text-xl font-semibold text-highlighted">Password changed</h1>
      <p class="text-sm text-muted">Your password has been set. Other sessions were signed out.</p>
      <UButton to="/accounts/login" label="Sign in" />
    </div>
    <div v-else-if="invalidLink" class="flex flex-col items-center gap-3 text-center">
      <UIcon name="i-lucide-link-2-off" class="size-10 text-error" />
      <h1 class="text-xl font-semibold text-highlighted">Invalid reset link</h1>
      <p class="text-sm text-muted">The link is invalid or has expired. Request a new one.</p>
      <UButton to="/accounts/password-reset" label="Request a new link" />
    </div>
    <UAuthForm
      v-else
      :schema="schema"
      :fields="fields"
      :loading="loading"
      icon="i-lucide-lock-keyhole"
      title="Choose a new password"
      :submit="{ label: 'Set password', block: true }"
      @submit="onSubmit"
    >
      <template #validation>
        <UAlert v-if="errorMessage" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="errorMessage" />
      </template>
    </UAuthForm>
  </AccountsShell>
</template>
