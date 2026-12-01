<script setup lang="ts">
definePageMeta({ layout: false })

const config = useAdminConfig()
const { t } = useI18n()
useHead({ title: () => `${t('knit.admin.login.title')} · ${config.value.title}` })

const route = useRoute()
const { signIn, signInWithPasskey, verifyTotp, verifyBackupCode, canAccessAdmin } = useAuth()
const { data: signInOptions } = await useSignInOptions()

const state = reactive({ email: '', password: '' })
// A failed provider sign-in comes back with `?error=<code>`.
// `unable_to_create_session`: a staff member signing in with a provider while two-factor is required for staff.
const errorMessage = ref(typeof route.query['error'] === 'string'
  ? t(route.query['error'] === 'unable_to_create_session' ? 'knit.accounts.providers.staffUseCode' : 'knit.admin.login.providerFailed')
  : '')
const loading = ref(false)
const showPassword = ref(false)

/** The second step, shown when the account uses two-factor authentication. */
const twoFactor = reactive({ active: false, backup: false, code: '', trust: false })

const redirectTo = computed(() => {
  const r = route.query['redirect']
  return typeof r === 'string' && r.startsWith('/') && !r.startsWith('//') ? r : '/admin'
})

async function onSubmit(): Promise<void> {
  errorMessage.value = ''
  loading.value = true
  try {
    const { error, twoFactorRequired } = await signIn(state.email, state.password, { twoFactorPage: false })
    if (error) {
      errorMessage.value = error.message ?? t('knit.admin.login.invalid')
      return
    }
    if (twoFactorRequired) {
      twoFactor.active = true
      return
    }
    await enter()
  }
  finally {
    loading.value = false
  }
}

async function enter(): Promise<void> {
  if (!canAccessAdmin.value) {
    errorMessage.value = t('knit.admin.login.noAccess')
    return
  }
  await navigateTo(redirectTo.value)
}

async function onVerify(): Promise<void> {
  errorMessage.value = ''
  loading.value = true
  try {
    const code = twoFactor.code.replace(/\s+/g, '')
    const { error } = twoFactor.backup ? await verifyBackupCode(code, twoFactor.trust) : await verifyTotp(code, twoFactor.trust)
    if (error) {
      errorMessage.value = error.message ?? t('knit.admin.login.invalidCode')
      return
    }
    await enter()
  }
  finally {
    loading.value = false
  }
}

async function onPasskey(): Promise<void> {
  errorMessage.value = ''
  const { error } = await signInWithPasskey()
  if (error) {
    errorMessage.value = error.message ?? t('knit.admin.login.passkeyFailed')
    return
  }
  await enter()
}

const providers = useSignInButtons(signInOptions, redirectTo, onPasskey)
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
        <UForm v-if="twoFactor.active" :state="twoFactor" class="space-y-5" @submit="onVerify">
          <div>
            <h2 class="font-medium text-highlighted">{{ t('knit.admin.login.twoFactorTitle') }}</h2>
            <p class="mt-1 text-sm text-muted">{{ twoFactor.backup ? t('knit.admin.login.backupDescription') : t('knit.admin.login.twoFactorDescription') }}</p>
          </div>
          <UFormField :label="twoFactor.backup ? t('knit.admin.login.backupCode') : t('knit.admin.login.code')" name="code" required>
            <UInput
              v-model="twoFactor.code"
              :autocomplete="twoFactor.backup ? 'off' : 'one-time-code'"
              :inputmode="twoFactor.backup ? 'text' : 'numeric'"
              icon="i-lucide-shield-check"
              size="lg"
              class="w-full"
              autofocus
            />
          </UFormField>
          <UCheckbox v-model="twoFactor.trust" :label="t('knit.admin.login.trustDevice')" />
          <UAlert v-if="errorMessage" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="errorMessage" />
          <UButton type="submit" :label="t('knit.admin.login.verify')" size="lg" block :loading="loading" />
          <UButton
            :label="twoFactor.backup ? t('knit.admin.login.useApp') : t('knit.admin.login.useBackupCode')"
            variant="link"
            size="sm"
            block
            @click="twoFactor.backup = !twoFactor.backup; errorMessage = ''"
          />
          <UButton
            :label="t('knit.accounts.twoFactor.backToSignIn')"
            icon="i-lucide-arrow-left"
            color="neutral"
            variant="link"
            size="sm"
            block
            @click="Object.assign(twoFactor, { active: false, backup: false, code: '' }); errorMessage = ''"
          />
        </UForm>
        <UForm v-else :state="state" class="space-y-5" @submit="onSubmit">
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
          <template v-if="providers.length">
            <USeparator :label="t('knit.admin.login.or')" />
            <div class="space-y-2">
              <UButton v-for="(button, index) in providers" :key="index" v-bind="button" color="neutral" variant="subtle" size="lg" block />
            </div>
          </template>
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
