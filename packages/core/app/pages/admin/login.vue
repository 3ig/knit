<script setup lang="ts">
definePageMeta({ layout: false })

const config = useAdminConfig()
useHead({ title: () => `Log in · ${config.value.title}` })

const route = useRoute()
const { signIn, canAccessAdmin } = useAuth()

const state = reactive({ email: '', password: '' })
const errorMessage = ref('')
const loading = ref(false)
const showPassword = ref(false)

const redirectTo = computed(() => {
  const r = route.query.redirect
  return typeof r === 'string' && r.startsWith('/') && !r.startsWith('//') ? r : '/admin'
})

async function onSubmit(): Promise<void> {
  errorMessage.value = ''
  loading.value = true
  try {
    const { error } = await signIn(state.email, state.password)
    if (error) {
      errorMessage.value = error.message ?? 'Invalid email or password.'
      return
    }
    if (!canAccessAdmin.value) {
      errorMessage.value = 'This account does not have admin access.'
      return
    }
    await navigateTo(redirectTo.value)
  }
  finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="relative flex min-h-dvh flex-col items-center justify-center bg-default px-4 py-12">
    <div class="absolute inset-x-0 top-0 z-10">
      <AdminImpersonationBanner />
    </div>
    <div
      aria-hidden="true"
      class="pointer-events-none absolute inset-x-0 top-0 h-96 bg-linear-to-b from-primary/10 to-transparent"
    />
    <div class="absolute end-4 top-4">
      <UTooltip text="Toggle light / dark">
        <UColorModeButton />
      </UTooltip>
    </div>

    <div class="relative w-full max-w-sm space-y-6">
      <div class="flex flex-col items-center gap-3 text-center">
        <span class="flex size-12 items-center justify-center rounded-xl bg-primary text-inverted shadow-lg shadow-primary/25">
          <UIcon :name="config.icon" class="size-6" />
        </span>
        <div>
          <h1 class="text-xl font-semibold text-highlighted">{{ config.title }}</h1>
          <p class="mt-1 text-sm text-muted">Sign in with an admin account to continue.</p>
        </div>
      </div>

      <UCard :ui="{ body: 'sm:p-6' }">
        <UForm :state="state" class="space-y-5" @submit="onSubmit">
          <UFormField label="Email" name="email" required>
            <UInput
              v-model="state.email"
              type="email"
              autocomplete="username"
              icon="i-lucide-mail"
              placeholder="you@example.com"
              size="lg"
              class="w-full"
              autofocus
            />
          </UFormField>
          <UFormField label="Password" name="password" required>
            <UInput
              v-model="state.password"
              :type="showPassword ? 'text' : 'password'"
              autocomplete="current-password"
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
                  :aria-label="showPassword ? 'Hide password' : 'Show password'"
                  :aria-pressed="showPassword"
                  @click="showPassword = !showPassword"
                />
              </template>
            </UInput>
          </UFormField>
          <UAlert
            v-if="errorMessage"
            color="error"
            variant="subtle"
            icon="i-lucide-circle-alert"
            :title="errorMessage"
          />
          <UButton type="submit" label="Sign in" size="lg" block :loading="loading" />
        </UForm>
      </UCard>

      <p class="text-center text-xs text-dimmed">
        No admin yet? Run <code class="rounded bg-elevated px-1.5 py-0.5 font-mono text-toned">pnpm manage createsuperuser</code>
      </p>
    </div>
  </div>
</template>
