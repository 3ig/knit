<script setup lang="ts">
definePageMeta({ layout: false })

const { t } = useI18n()
useHead({ title: () => t('knit.accounts.logout.title') })

const config = useAccountsConfig()
const route = useRoute()
const { signOut } = useAuth()
/** "Sign in again" returns to `?redirect=` (an invitation opened with another account, say). */
const signInAgain = computed(() => {
  const back = accountsSafeRedirect(route.query['redirect'], '')
  return back ? { path: '/accounts/login', query: { redirect: back } } : '/accounts/login'
})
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
      <h1 class="text-xl font-semibold text-highlighted">{{ done ? t('knit.accounts.logout.done') : t('knit.accounts.logout.signingOut') }}</h1>
      <p v-if="done" class="text-sm text-muted">{{ t('knit.accounts.logout.description') }}</p>
      <div v-if="done" class="flex gap-2">
        <UButton :to="signInAgain" :label="t('knit.accounts.logout.signInAgain')" />
        <UButton :to="config.logoutRedirect" :label="t('knit.common.continue')" color="neutral" variant="subtle" />
      </div>
    </div>
  </AccountsShell>
</template>
