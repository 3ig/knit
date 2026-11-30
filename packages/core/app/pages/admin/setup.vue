<script setup lang="ts">
import type { SetupStatusResponse } from '#framework/setup-types'
import { SETUP_MIN_PASSWORD } from '#framework/setup-types'

definePageMeta({ layout: false })

const config = useAdminConfig()
useHead({ title: () => `Set up · ${config.value.title}` })
const { signIn } = useAuth()
const setupState = useState<SetupStatusResponse['state'] | null>('framework:setup-state')

const state = reactive({ name: '', email: '', password: '', confirm: '' })
const form = useTemplateRef('form')
const loading = ref(false)
const errorMessage = ref('')
const showPassword = ref(false)

function validate(s: typeof state) {
  const errors: { name: string, message: string }[] = []
  if (!s.name.trim()) errors.push({ name: 'name', message: 'Name is required.' })
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email.trim())) errors.push({ name: 'email', message: 'Enter a valid email address.' })
  if (s.password.length < SETUP_MIN_PASSWORD) errors.push({ name: 'password', message: `At least ${SETUP_MIN_PASSWORD} characters.` })
  if (s.confirm !== s.password) errors.push({ name: 'confirm', message: 'Passwords don’t match.' })
  return errors
}

async function onSubmit(): Promise<void> {
  errorMessage.value = ''
  loading.value = true
  try {
    await $fetch('/api/_framework/setup', {
      method: 'POST',
      body: { name: state.name, email: state.email, password: state.password },
    })
    const { error } = await signIn(state.email.trim().toLowerCase(), state.password)
    setupState.value = 'ready'
    if (error) {
      await navigateTo('/admin/login')
      return
    }
    await navigateTo('/admin')
  }
  catch (error) {
    const { issues, message } = adminParseError(error)
    if (issues.length) form.value?.setErrors(issues.map(i => ({ name: i.path, message: i.message })))
    else errorMessage.value = message
  }
  finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="relative flex min-h-dvh flex-col items-center justify-center bg-default px-4 py-12">
    <div
      aria-hidden="true"
      class="pointer-events-none absolute inset-x-0 top-0 h-96 bg-linear-to-b from-primary/10 to-transparent"
    />
    <div class="absolute end-4 top-4">
      <UTooltip text="Toggle light / dark">
        <UColorModeButton />
      </UTooltip>
    </div>

    <div class="relative w-full max-w-md space-y-6">
      <div class="flex flex-col items-center gap-3 text-center">
        <span class="flex size-12 items-center justify-center rounded-xl bg-primary text-inverted shadow-lg shadow-primary/25">
          <UIcon :name="config.icon" class="size-6" />
        </span>
        <div>
          <h1 class="text-xl font-semibold text-highlighted">Welcome to {{ config.title }}</h1>
          <p class="mt-1 text-sm text-muted">
            {{ setupState === 'needs-admin' ? 'Create the first admin account to get started.' : 'One more step before you can sign in.' }}
          </p>
        </div>
      </div>

      <UCard :ui="{ body: 'sm:p-6' }">
        <UForm
          v-if="setupState === 'needs-admin'"
          ref="form"
          :state="state"
          :validate="validate"
          class="space-y-5"
          @submit="onSubmit"
        >
          <UFormField label="Name" name="name" required>
            <UInput
              v-model="state.name"
              autocomplete="name"
              icon="i-lucide-user"
              placeholder="Ada Lovelace"
              size="lg"
              class="w-full"
              autofocus
            />
          </UFormField>
          <UFormField label="Email" name="email" required>
            <UInput
              v-model="state.email"
              type="email"
              autocomplete="username"
              icon="i-lucide-mail"
              placeholder="you@example.com"
              size="lg"
              class="w-full"
            />
          </UFormField>
          <UFormField label="Password" name="password" required :help="`At least ${SETUP_MIN_PASSWORD} characters.`">
            <UInput
              v-model="state.password"
              :type="showPassword ? 'text' : 'password'"
              autocomplete="new-password"
              icon="i-lucide-lock"
              size="lg"
              class="w-full"
              :ui="{ trailing: 'pe-1' }"
            >
              <template #trailing>
                <UButton
                  color="neutral"
                  variant="link"
                  size="sm"
                  :icon="showPassword ? 'i-lucide-eye-off' : 'i-lucide-eye'"
                  :aria-label="showPassword ? 'Hide passwords' : 'Show passwords'"
                  :aria-pressed="showPassword"
                  @click="showPassword = !showPassword"
                />
              </template>
            </UInput>
          </UFormField>
          <UFormField label="Confirm password" name="confirm" required>
            <UInput
              v-model="state.confirm"
              :type="showPassword ? 'text' : 'password'"
              autocomplete="new-password"
              icon="i-lucide-lock-keyhole"
              size="lg"
              class="w-full"
            />
          </UFormField>
          <UAlert
            v-if="errorMessage"
            color="error"
            variant="subtle"
            icon="i-lucide-circle-alert"
            :title="errorMessage"
          />
          <UButton type="submit" label="Create admin account" icon="i-lucide-shield-check" size="lg" block :loading="loading" />
        </UForm>

        <UAlert
          v-else-if="setupState === 'needs-migrations'"
          color="warning"
          variant="subtle"
          icon="i-lucide-database"
          title="The database isn’t set up yet"
        >
          <template #description>
            Stop the dev server, run
            <code class="rounded bg-elevated px-1.5 py-0.5 font-mono text-toned">pnpm manage migrate</code>,
            then start it again.
          </template>
        </UAlert>

        <UAlert
          v-else
          color="neutral"
          variant="subtle"
          icon="i-lucide-terminal"
          title="Create an admin from the command line"
        >
          <template #description>
            Browser setup is disabled in this environment. Run
            <code class="rounded bg-elevated px-1.5 py-0.5 font-mono text-toned">pnpm manage createsuperuser</code>.
          </template>
        </UAlert>
      </UCard>

      <p v-if="setupState === 'needs-admin'" class="text-center text-xs text-dimmed">
        This page only works until the first admin exists. Prefer the terminal? Run
        <code class="rounded bg-elevated px-1.5 py-0.5 font-mono text-toned">pnpm manage createsuperuser</code>
      </p>
    </div>
  </div>
</template>
