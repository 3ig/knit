<script setup lang="ts">
definePageMeta({ layout: false, middleware: 'auth' })
useHead({ title: 'Your account' })

const route = useRoute()
const toast = useToast()
const { user, isSuperuser, isStaff, canAccessAdmin, permissions, updateProfile, sendVerificationEmail } = useAuth()

const state = reactive({ name: user.value?.name ?? '' })
const saving = ref(false)
const resent = ref(false)

const role = computed(() => (isSuperuser.value ? 'Superuser' : isStaff.value ? 'Staff' : 'Member'))

async function save(): Promise<void> {
  if (!state.name.trim()) return
  saving.value = true
  try {
    const { error } = await updateProfile({ name: state.name.trim() })
    if (error) toast.add({ title: error.message ?? 'Could not save.', color: 'error', icon: 'i-lucide-circle-alert' })
    else toast.add({ title: 'Profile saved', color: 'success', icon: 'i-lucide-check' })
  }
  finally {
    saving.value = false
  }
}

async function resend(): Promise<void> {
  if (!user.value) return
  const { error } = await sendVerificationEmail(user.value.email)
  if (error) toast.add({ title: error.message ?? 'Could not send the email.', color: 'error' })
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
        v-if="route.query.welcome && !user.emailVerified"
        color="info"
        variant="subtle"
        icon="i-lucide-mail"
        title="Welcome! Check your inbox to verify your email address."
      />

      <UForm :state="state" class="space-y-4" @submit="save">
        <UFormField label="Name" name="name" required>
          <UInput v-model="state.name" autocomplete="name" class="w-full" />
        </UFormField>
        <UFormField label="Email" name="email">
          <div class="flex flex-wrap items-center gap-2">
            <UInput :model-value="user.email" disabled class="min-w-0 flex-1" />
            <UBadge
              :label="user.emailVerified ? 'Verified' : 'Not verified'"
              :color="user.emailVerified ? 'success' : 'warning'"
              :icon="user.emailVerified ? 'i-lucide-badge-check' : 'i-lucide-circle-alert'"
              variant="subtle"
            />
            <template v-if="!user.emailVerified">
              <span v-if="resent" class="text-sm text-success">Link sent.</span>
              <UButton v-else label="Resend link" size="sm" variant="link" @click="resend" />
            </template>
          </div>
        </UFormField>
        <UButton type="submit" label="Save" :loading="saving" />
      </UForm>

      <USeparator />

      <div class="space-y-2">
        <h2 class="text-sm font-semibold text-highlighted">Permissions</h2>
        <p v-if="isSuperuser" class="text-sm text-muted">Superusers hold every permission.</p>
        <div v-else-if="permissions.length" class="flex flex-wrap gap-1.5" data-testid="permissions">
          <UBadge v-for="perm in permissions" :key="perm" :label="perm" color="neutral" variant="outline" class="font-mono" />
        </div>
        <p v-else class="text-sm text-muted">No permissions assigned.</p>
      </div>

      <div class="flex flex-wrap gap-2">
        <UButton to="/accounts/password" icon="i-lucide-lock-keyhole" label="Change password" color="neutral" variant="subtle" />
        <UButton v-if="canAccessAdmin" to="/admin" icon="i-lucide-shield-check" label="Admin" color="neutral" variant="subtle" />
        <UButton to="/accounts/logout" icon="i-lucide-log-out" label="Sign out" color="error" variant="ghost" />
      </div>
    </div>
  </AccountsShell>
</template>
