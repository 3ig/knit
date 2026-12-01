<script setup lang="ts">
definePageMeta({ layout: false })

const config = useAdminConfig()
const { t } = useI18n()
useHead({ title: () => `${t('knit.admin.login.title')} · ${config.value.title}` })

const route = useRoute()
const { signIn, canAccessAdmin } = useAuth()

const state = reactive({ email: '', password: '' })
const errorMessage = ref('')
const loading = ref(false)
const showPassword = ref(false)

const redirectTo = computed(() => {
  const r = route.query['redirect']
  return typeof r === 'string' && r.startsWith('/') && !r.startsWith('//') ? r : '/admin'
})

async function onSubmit(): Promise<void> {
  errorMessage.value = ''
  loading.value = true
  try {
    const { error } = await signIn(state.email, state.password)
    if (error) {
      errorMessage.value = error.message ?? t('knit.admin.login.invalid')
      return
    }
    if (!canAccessAdmin.value) {
      errorMessage.value = t('knit.admin.login.noAccess')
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
    <div class="absolute end-4 top-4 flex items-center gap-1">
      <KnitLocaleSelect />
      <UTooltip :text="t('knit.common.toggleColorMode')">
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
          <p class="mt-1 text-sm text-muted">{{ t('knit.admin.login.subtitle') }}</p>
        </div>
      </div>

      <UCard :ui="{ body: 'sm:p-6' }">
        <UForm :state="state" class="space-y-5" @submit="onSubmit">
          <UFormField :label="t('knit.common.email')" name="email" required>
            <UInput
              v-model="state.email"
              type="email"
              autocomplete="username"
              icon="i-lucide-mail"
              :placeholder="t('knit.common.emailPlaceholder')"
              size="lg"
              class="w-full"
              autofocus
            />
          </UFormField>
          <UFormField :label="t('knit.common.password')" name="password" required>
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
                  :aria-label="showPassword ? t('knit.common.hidePassword') : t('knit.common.showPassword')"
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
          <UButton type="submit" :label="t('knit.admin.login.submit')" size="lg" block :loading="loading" />
        </UForm>
      </UCard>

      <p class="text-center text-xs text-dimmed">
        <i18n-t keypath="knit.admin.login.noAdmin" scope="global">
          <template #command>
            <code class="rounded bg-elevated px-1.5 py-0.5 font-mono text-toned">pnpm manage createsuperuser</code>
          </template>
        </i18n-t>
      </p>
    </div>
  </div>
</template>
