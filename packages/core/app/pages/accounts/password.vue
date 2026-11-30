<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { z } from 'zod'

definePageMeta({ layout: false, middleware: 'auth' })
useHead({ title: 'Change password' })

const { changePassword } = useAuth()

const fields: AuthFormField[] = [
  { name: 'current', type: 'password', label: 'Current password', autocomplete: 'current-password', required: true },
  { name: 'password', type: 'password', label: 'New password', autocomplete: 'new-password', required: true, description: 'At least 8 characters.' },
  { name: 'confirm', type: 'password', label: 'Confirm new password', autocomplete: 'new-password', required: true },
  { name: 'revoke', type: 'checkbox', label: 'Sign out my other sessions', defaultValue: true },
]
const schema = z
  .object({
    current: z.string().min(1, 'Enter your current password.'),
    password: z.string().min(8, 'At least 8 characters.').max(128),
    confirm: z.string(),
    revoke: z.boolean().optional(),
  })
  .refine(v => v.password === v.confirm, { path: ['confirm'], message: 'Passwords don’t match.' })
type Schema = z.output<typeof schema>

const done = ref(false)
const errorMessage = ref('')
const loading = ref(false)

async function onSubmit(event: FormSubmitEvent<Schema>): Promise<void> {
  errorMessage.value = ''
  loading.value = true
  try {
    const { error } = await changePassword(event.data.current, event.data.password, event.data.revoke ?? true)
    if (error) {
      errorMessage.value = error.message ?? 'Could not change the password.'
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
      <p class="text-sm text-muted">Use your new password the next time you sign in.</p>
      <UButton to="/accounts/profile" label="Back to profile" />
    </div>
    <UAuthForm
      v-else
      :schema="schema"
      :fields="fields"
      :loading="loading"
      icon="i-lucide-lock-keyhole"
      title="Change password"
      :submit="{ label: 'Change password', block: true }"
      @submit="onSubmit"
    >
      <template #validation>
        <UAlert v-if="errorMessage" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="errorMessage" />
      </template>
    </UAuthForm>
    <template v-if="!done" #footer>
      <ULink to="/accounts/profile" class="font-medium text-primary">Back to profile</ULink>
    </template>
  </AccountsShell>
</template>
