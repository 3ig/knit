<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { z } from 'zod'

definePageMeta({ layout: false })

const { t } = useI18n()
useHead({ title: () => t('knit.accounts.reset.title') })

const { requestPasswordReset, user } = useAuth()

const fields = computed<AuthFormField[]>(() => [
  {
    name: 'email',
    type: 'email',
    label: t('knit.common.email'),
    placeholder: t('knit.common.emailPlaceholder'),
    autocomplete: 'email',
    required: true,
    ...(user.value?.email !== undefined ? { defaultValue: user.value.email } : {}),
  },
])
const createSchema = () => z.object({ email: z.email(t('knit.common.invalidEmail')) })
const schema = computed(createSchema)
type Schema = z.output<ReturnType<typeof createSchema>>

const sentTo = ref('')
const errorMessage = ref('')
const loading = ref(false)

async function onSubmit(event: FormSubmitEvent<Schema>): Promise<void> {
  errorMessage.value = ''
  loading.value = true
  try {
    const { error } = await requestPasswordReset(event.data.email)
    if (error) {
      errorMessage.value = error.message ?? t('knit.accounts.reset.failed')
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
      <h1 class="text-xl font-semibold text-highlighted">{{ t('knit.accounts.reset.checkEmail') }}</h1>
      <i18n-t keypath="knit.accounts.reset.sentTo" tag="p" scope="global" class="text-sm text-muted">
        <template #email>
          <span class="font-medium text-default">{{ sentTo }}</span>
        </template>
      </i18n-t>
      <UButton to="/accounts/login" :label="t('knit.accounts.reset.backToSignIn')" variant="subtle" />
    </div>
    <UAuthForm
      v-else
      :schema="schema"
      :fields="fields"
      :loading="loading"
      icon="i-lucide-key-round"
      :title="t('knit.accounts.reset.heading')"
      :description="t('knit.accounts.reset.description')"
      :submit="{ label: t('knit.accounts.reset.submit'), block: true }"
      @submit="onSubmit"
    >
      <template #validation>
        <UAlert v-if="errorMessage" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="errorMessage" />
      </template>
    </UAuthForm>
    <template v-if="!sentTo" #footer>
      <ULink to="/accounts/login" class="font-medium text-primary">{{ t('knit.accounts.reset.backToSignIn') }}</ULink>
    </template>
  </AccountsShell>
</template>
