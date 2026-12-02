<script setup lang="ts">
import { organizationSlug, type OrganizationSummary } from '../../../../shared/organizations'

definePageMeta({ layout: false, middleware: 'auth' })

const { t } = useI18n()
useHead({ title: () => t('knit.accounts.organizations.title') })

const { organizations, activeOrganizationId, refresh, setActive, create } = useOrganization()
const { done, fail } = await useKnitOrganizationPage()
const { error } = await useAsyncData('knit:organizations:list', () => refresh())

const state = reactive({ name: '', slug: '' })
/** The slug follows the name until it is edited by hand. */
const slugTouched = ref(false)
watch(() => state.name, (name) => {
  if (!slugTouched.value) state.slug = organizationSlug(name)
})
const creating = ref(false)
const switching = ref<string | null>(null)

async function submit(): Promise<void> {
  const name = state.name.trim()
  const slug = organizationSlug(state.slug || name)
  if (!name || !slug) return
  creating.value = true
  try {
    const { error } = await create(name, slug)
    if (error) return fail(error.message, t('knit.accounts.organizations.createFailed'))
    done(t('knit.accounts.organizations.created'))
    state.name = ''
    state.slug = ''
    slugTouched.value = false
  }
  finally {
    creating.value = false
  }
}

async function activate(org: OrganizationSummary): Promise<void> {
  switching.value = org.id
  try {
    const { error } = await setActive(org.id)
    if (error) return fail(error.message, t('knit.accounts.organizations.switchFailed'))
    done(t('knit.accounts.organizations.switched', { name: org.name }))
  }
  finally {
    switching.value = null
  }
}
</script>

<template>
  <AccountsShell wide>
    <div class="space-y-8">
      <div class="space-y-1">
        <UButton to="/accounts/profile" icon="i-lucide-arrow-left" :label="t('knit.accounts.profile.title')" color="neutral" variant="link" class="px-0" />
        <h1 class="text-xl font-semibold text-highlighted">{{ t('knit.accounts.organizations.title') }}</h1>
        <p class="text-sm text-muted">{{ t('knit.accounts.organizations.description') }}</p>
      </div>

      <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="t('knit.accounts.organizations.loadFailed')" />
      <p v-else-if="!organizations.length" class="text-sm text-muted" data-testid="no-organizations">{{ t('knit.accounts.organizations.empty') }}</p>
      <ul v-else class="divide-y divide-default rounded-md border border-default" data-testid="organizations">
        <li v-for="org in organizations" :key="org.id" class="flex flex-wrap items-center gap-3 px-4 py-3">
          <UAvatar :alt="org.name" v-bind="org.logo ? { src: org.logo } : {}" icon="i-lucide-building-2" size="md" />
          <div class="min-w-0 flex-1">
            <p class="truncate font-medium text-highlighted">{{ org.name }}</p>
            <p class="truncate text-xs text-muted">{{ org.slug }}</p>
          </div>
          <UBadge v-if="org.id === activeOrganizationId" :label="t('knit.accounts.organizations.active')" color="primary" variant="subtle" icon="i-lucide-check" />
          <UButton
            v-else
            :label="t('knit.accounts.organizations.switch')"
            :loading="switching === org.id"
            color="neutral"
            variant="subtle"
            size="sm"
            @click="activate(org)"
          />
          <UButton :to="`/accounts/organizations/${encodeURIComponent(org.id)}`" :label="t('knit.accounts.organizations.manage')" icon="i-lucide-settings" color="neutral" variant="ghost" size="sm" />
        </li>
      </ul>

      <USeparator />

      <UForm :state="state" class="space-y-4" @submit="submit">
        <h2 class="text-sm font-semibold text-highlighted">{{ t('knit.accounts.organizations.create') }}</h2>
        <div class="grid gap-4 sm:grid-cols-2">
          <UFormField :label="t('knit.accounts.organizations.name')" name="name" required>
            <UInput v-model="state.name" class="w-full" maxlength="100" />
          </UFormField>
          <UFormField :label="t('knit.accounts.organizations.slug')" name="slug" :help="t('knit.accounts.organizations.slugHelp')" required>
            <UInput v-model="state.slug" class="w-full font-mono" maxlength="48" @update:model-value="slugTouched = true" />
          </UFormField>
        </div>
        <UButton type="submit" icon="i-lucide-plus" :label="t('knit.accounts.organizations.createSubmit')" :loading="creating" :disabled="!state.name.trim()" />
      </UForm>
    </div>
  </AccountsShell>
</template>
