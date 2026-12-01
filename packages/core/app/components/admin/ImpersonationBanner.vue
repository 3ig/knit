<script setup lang="ts">
/**
 * Shown while an admin is impersonating a user (BetterAuth admin `impersonateUser`).
 * Rendered by core's default layout and the admin login page.
 */
const { session, user, ready, fetchSession, client } = useAuth()
if (!ready.value) await fetchSession()

const toast = useToast()
const { t } = useI18n()
const stopping = ref(false)
const impersonating = computed(() => Boolean(session.value?.impersonatedBy))

async function stop(): Promise<void> {
  stopping.value = true
  const impersonatedId = user.value?.id
  try {
    const { error } = await client.admin.stopImpersonating()
    if (error) throw new Error(error.message ?? t('knit.admin.impersonation.stopFailed'))
    await navigateTo(impersonatedId ? `/admin/users/${encodeURIComponent(impersonatedId)}` : '/admin', { external: true })
  }
  catch (error) {
    toast.add({ title: t('knit.admin.impersonation.stopFailed'), ...(error instanceof Error ? { description: error.message } : {}), color: 'error' })
  }
  finally {
    stopping.value = false
  }
}
</script>

<template>
  <UBanner
    v-if="impersonating"
    color="warning"
    icon="i-lucide-venetian-mask"
    :title="t('knit.admin.impersonation.banner', { name: user?.name || user?.email || '' })"
    :actions="[{ label: t('knit.admin.impersonation.stop'), icon: 'i-lucide-log-out', color: 'neutral', variant: 'solid', loading: stopping, onClick: stop }]"
  />
</template>
