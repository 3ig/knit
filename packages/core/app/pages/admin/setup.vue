<script setup lang="ts">
import type { SetupStatusResponse } from '#framework/setup-types'
import { SETUP_MIN_PASSWORD } from '#framework/setup-types'

definePageMeta({ layout: false })

const config = useAdminConfig()
const { t } = useI18n()
useHead({ title: () => `${t('knit.setup.title')} · ${config.value.title}` })
const { signIn } = useAuth()
const setupState = useState<SetupStatusResponse['state'] | null>('framework:setup-state')

const state = reactive({ name: '', email: '', password: '', confirm: '' })
const form = useTemplateRef('form')
const loading = ref(false)
const errorMessage = ref('')
const showPassword = ref(false)

function validate(s: typeof state) {
  const errors: { name: string, message: string }[] = []
  if (!s.name.trim()) errors.push({ name: 'name', message: t('knit.setup.nameRequired') })
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email.trim())) errors.push({ name: 'email', message: t('knit.common.invalidEmail') })
  if (s.password.length < SETUP_MIN_PASSWORD) errors.push({ name: 'password', message: t('knit.common.minPassword', { count: SETUP_MIN_PASSWORD }) })
  if (s.confirm !== s.password) errors.push({ name: 'confirm', message: t('knit.common.passwordsDontMatch') })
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
    <div class="absolute end-4 top-4 flex items-center gap-1">
      <KnitLocaleSelect />
      <UTooltip :text="t('knit.common.toggleColorMode')">
        <UColorModeButton />
      </UTooltip>
    </div>

    <div class="relative w-full max-w-md space-y-6">
      <div class="flex flex-col items-center gap-3 text-center">
        <span class="flex size-12 items-center justify-center rounded-xl bg-primary text-inverted shadow-lg shadow-primary/25">
          <UIcon :name="config.icon" class="size-6" />
        </span>
        <div>
          <h1 class="text-xl font-semibold text-highlighted">{{ t('knit.setup.welcome', { title: config.title }) }}</h1>
          <p class="mt-1 text-sm text-muted">
            {{ setupState === 'needs-admin' ? t('knit.setup.createFirst') : t('knit.setup.oneMoreStep') }}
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
          <UFormField :label="t('knit.common.name')" name="name" required>
            <UInput
              v-model="state.name"
              autocomplete="name"
              icon="i-lucide-user"
              :placeholder="t('knit.setup.namePlaceholder')"
              size="lg"
              class="w-full"
              autofocus
            />
          </UFormField>
          <UFormField :label="t('knit.common.email')" name="email" required>
            <UInput
              v-model="state.email"
              type="email"
              autocomplete="username"
              icon="i-lucide-mail"
              :placeholder="t('knit.common.emailPlaceholder')"
              size="lg"
              class="w-full"
            />
          </UFormField>
          <UFormField :label="t('knit.common.password')" name="password" required :help="t('knit.common.minPassword', { count: SETUP_MIN_PASSWORD })">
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
                  :aria-label="showPassword ? t('knit.setup.hidePasswords') : t('knit.setup.showPasswords')"
                  :aria-pressed="showPassword"
                  @click="showPassword = !showPassword"
                />
              </template>
            </UInput>
          </UFormField>
          <UFormField :label="t('knit.setup.confirmPassword')" name="confirm" required>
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
          <UButton type="submit" :label="t('knit.setup.submit')" icon="i-lucide-shield-check" size="lg" block :loading="loading" />
        </UForm>

        <UAlert
          v-else-if="setupState === 'needs-migrations'"
          color="warning"
          variant="subtle"
          icon="i-lucide-database"
          :title="t('knit.setup.needsMigrations')"
        >
          <template #description>
            <i18n-t keypath="knit.setup.needsMigrationsDescription" scope="global">
              <template #command>
                <code class="rounded bg-elevated px-1.5 py-0.5 font-mono text-toned">pnpm manage migrate</code>
              </template>
            </i18n-t>
          </template>
        </UAlert>

        <UAlert
          v-else
          color="neutral"
          variant="subtle"
          icon="i-lucide-terminal"
          :title="t('knit.setup.disabled')"
        >
          <template #description>
            <i18n-t keypath="knit.setup.disabledDescription" scope="global">
              <template #command>
                <code class="rounded bg-elevated px-1.5 py-0.5 font-mono text-toned">pnpm manage createsuperuser</code>
              </template>
            </i18n-t>
          </template>
        </UAlert>
      </UCard>

      <p v-if="setupState === 'needs-admin'" class="text-center text-xs text-dimmed">
        <i18n-t keypath="knit.setup.footer" scope="global">
          <template #command>
            <code class="rounded bg-elevated px-1.5 py-0.5 font-mono text-toned">pnpm manage createsuperuser</code>
          </template>
        </i18n-t>
      </p>
    </div>
  </div>
</template>
