<script setup lang="ts">
definePageMeta({ layout: false })
useHead({ title: 'Signed out' })

const config = useAccountsConfig()
const { signOut } = useAuth()
const done = ref(false)

// Cookies are cleared by BetterAuth on the client, so sign out after hydration.
onMounted(async () => {
  await signOut()
  done.value = true
})
</script>

<template>
  <AccountsShell>
    <div class="flex flex-col items-center gap-3 text-center">
      <UIcon :name="done ? 'i-lucide-log-out' : 'i-lucide-loader-circle'" class="size-10 text-primary" :class="{ 'animate-spin': !done }" />
      <h1 class="text-xl font-semibold text-highlighted">{{ done ? 'You are signed out' : 'Signing out…' }}</h1>
      <p v-if="done" class="text-sm text-muted">Your session has ended on this device.</p>
      <div v-if="done" class="flex gap-2">
        <UButton to="/accounts/login" label="Sign in again" />
        <UButton :to="config.logoutRedirect" label="Continue" color="neutral" variant="subtle" />
      </div>
    </div>
  </AccountsShell>
</template>
