<script setup lang="ts">
definePageMeta({ layout: false, middleware: 'auth' })

const { t } = useI18n()
useHead({ title: () => t('knit.accounts.profile.title') })

const route = useRoute()
const toast = useToast()
const { user, isSuperuser, isStaff, canAccessAdmin, permissions, updateProfile, sendVerificationEmail } = useAuth()
const { data: signInOptions } = await useSignInOptions()

const state = reactive({ name: user.value?.name ?? '' })
const saving = ref(false)
const resent = ref(false)

const role = computed(() => t(isSuperuser.value ? 'knit.common.superuser' : isStaff.value ? 'knit.common.staff' : 'knit.common.member'))

async function save(): Promise<void> {
  if (!state.name.trim()) return
  saving.value = true
  try {
    const { error } = await updateProfile({ name: state.name.trim() })
    if (error) toast.add({ title: error.message ?? t('knit.accounts.profile.saveFailed'), color: 'error', icon: 'i-lucide-circle-alert' })
    else toast.add({ title: t('knit.accounts.profile.saved'), color: 'success', icon: 'i-lucide-check' })
  }
  finally {
    saving.value = false
  }
}

async function resend(): Promise<void> {
  if (!user.value) return
  const { error } = await sendVerificationEmail(user.value.email)
  if (error) toast.add({ title: error.message ?? t('knit.accounts.login.sendFailed'), color: 'error' })
  else resent.value = true
}
</script>

<template>
  <AccountsShell wide>
    <div v-if="user" class="space-y-8">
      <div class="flex items-center gap-4">
        <UAvatar :alt="user.name" icon="i-lucide-user" size="xl" />
        <div class="min-w-0 flex-1">
          <h1 class="truncate text-xl font-semibold text-highlighted">{{ user.name }}</h1>
          <p class="truncate text-sm text-muted">{{ user.email }}</p>
        </div>
        <UBadge :label="role" :color="isSuperuser ? 'primary' : isStaff ? 'info' : 'neutral'" variant="subtle" />
      </div>

      <UAlert
        v-if="route.query['welcome'] && !user.emailVerified"
        color="info"
        variant="subtle"
        icon="i-lucide-mail"
        :title="t('knit.accounts.profile.welcome')"
      />

      <UForm :state="state" class="space-y-4" @submit="save">
        <UFormField :label="t('knit.common.name')" name="name" required>
          <UInput v-model="state.name" autocomplete="name" class="w-full" />
        </UFormField>
        <UFormField :label="t('knit.common.email')" name="email">
          <div class="flex flex-wrap items-center gap-2">
            <UInput :model-value="user.email" disabled class="min-w-0 flex-1" />
            <UBadge
              :label="user.emailVerified ? t('knit.accounts.profile.verified') : t('knit.accounts.profile.notVerified')"
              :color="user.emailVerified ? 'success' : 'warning'"
              :icon="user.emailVerified ? 'i-lucide-badge-check' : 'i-lucide-circle-alert'"
              variant="subtle"
            />
            <template v-if="!user.emailVerified">
              <span v-if="resent" class="text-sm text-success">{{ t('knit.accounts.profile.linkSent') }}</span>
              <UButton v-else :label="t('knit.accounts.profile.resendLink')" size="sm" variant="link" @click="resend" />
            </template>
          </div>
        </UFormField>
        <UButton type="submit" :label="t('knit.common.save')" :loading="saving" />
      </UForm>

      <USeparator />

      <div class="space-y-2">
        <h2 class="text-sm font-semibold text-highlighted">{{ t('knit.accounts.profile.permissions') }}</h2>
        <p v-if="isSuperuser" class="text-sm text-muted">{{ t('knit.accounts.profile.superuserPermissions') }}</p>
        <div v-else-if="permissions.length" class="flex flex-wrap gap-1.5" data-testid="permissions">
          <UBadge v-for="perm in permissions" :key="perm" :label="perm" color="neutral" variant="outline" class="font-mono" />
        </div>
        <p v-else class="text-sm text-muted">{{ t('knit.accounts.profile.noPermissions') }}</p>
      </div>

      <div class="flex flex-wrap gap-2">
        <UButton to="/accounts/password" icon="i-lucide-lock-keyhole" :label="t('knit.accounts.password.title')" color="neutral" variant="subtle" />
        <UButton to="/accounts/security" icon="i-lucide-shield-check" :label="t('knit.accounts.security.title')" color="neutral" variant="subtle" />
        <UButton v-if="signInOptions.organizations" to="/accounts/organizations" icon="i-lucide-building-2" :label="t('knit.accounts.profile.organizations')" color="neutral" variant="subtle" />
        <UButton v-if="canAccessAdmin" to="/admin" icon="i-lucide-shield-check" :label="t('knit.accounts.profile.admin')" color="neutral" variant="subtle" />
        <UButton to="/accounts/logout" icon="i-lucide-log-out" :label="t('knit.accounts.profile.signOut')" color="error" variant="ghost" />
      </div>
    </div>
  </AccountsShell>
</template>
