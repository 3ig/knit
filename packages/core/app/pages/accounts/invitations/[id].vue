<script setup lang="ts">
// Signed-out visitors go to /accounts/login (or sign up from there) and come back here.
definePageMeta({ layout: false, middleware: 'auth' })

const { t } = useI18n()
useHead({ title: () => t('knit.accounts.invitation.title') })

const route = useRoute()
const { user } = useAuth()
const { getInvitation, accept, decline } = useOrganization()
const { roleLabel, done, fail } = await useKnitOrganizationPage()

const id = computed(() => String(route.params['id']))
const { data: invitation, error } = await useAsyncData(() => `knit:invitation:${id.value}`, () => getInvitation(id.value))
const busy = ref<'accept' | 'decline' | null>(null)

async function answer(choice: 'accept' | 'decline'): Promise<void> {
  const current = invitation.value
  if (!current) return
  busy.value = choice
  try {
    const { error } = choice === 'accept' ? await accept(current.id) : await decline(current.id)
    if (error) return fail(error.message, t('knit.accounts.invitation.failed'))
    if (choice === 'accept') {
      done(t('knit.accounts.invitation.accepted', { organization: current.organizationName }))
      await navigateTo(`/accounts/organizations/${encodeURIComponent(current.organizationId)}`)
    }
    else {
      done(t('knit.accounts.invitation.declined'))
      await navigateTo('/accounts/organizations')
    }
  }
  finally {
    busy.value = null
  }
}
</script>

<template>
  <AccountsShell>
    <div class="space-y-6" data-testid="invitation">
      <div class="flex justify-center">
        <UAvatar icon="i-lucide-building-2" size="xl" />
      </div>
      <template v-if="invitation && !error">
        <div class="space-y-2 text-center">
          <h1 class="text-xl font-semibold text-highlighted">{{ t('knit.accounts.invitation.heading', { organization: invitation.organizationName }) }}</h1>
          <p class="text-sm text-muted">
            {{ t('knit.accounts.invitation.body', { inviter: invitation.inviterEmail, organization: invitation.organizationName, role: roleLabel(invitation.role) }) }}
          </p>
        </div>
        <div class="flex gap-2">
          <UButton :label="t('knit.accounts.invitation.accept')" icon="i-lucide-check" block :loading="busy === 'accept'" :disabled="busy !== null" @click="answer('accept')" />
          <UButton :label="t('knit.accounts.invitation.decline')" color="neutral" variant="subtle" block :loading="busy === 'decline'" :disabled="busy !== null" @click="answer('decline')" />
        </div>
      </template>
      <UAlert v-else color="warning" variant="subtle" icon="i-lucide-mail-x" :title="t('knit.accounts.invitation.invalid')" />
    </div>
    <template #footer>
      <p>{{ t('knit.accounts.invitation.signedInAs', { email: user?.email ?? '' }) }}</p>
      <ULink :to="{ path: '/accounts/logout', query: { redirect: route.fullPath } }" class="font-medium text-primary">{{ t('knit.accounts.invitation.switchAccount') }}</ULink>
    </template>
  </AccountsShell>
</template>
