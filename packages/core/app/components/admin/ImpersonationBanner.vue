<script setup lang="ts">
/**
 * Shown while an admin is impersonating a user (BetterAuth admin `impersonateUser`).
 * Rendered by core's default layout and the admin login page.
 */
const { session, user, ready, fetchSession, client } = useAuth()
if (!ready.value) await fetchSession()

const toast = useToast()
const stopping = ref(false)
const impersonating = computed(() => Boolean(session.value?.impersonatedBy))

async function stop(): Promise<void> {
  stopping.value = true
  const impersonatedId = user.value?.id
  try {
    const { error } = await client.admin.stopImpersonating()
    if (error) throw new Error(error.message ?? 'Could not stop impersonating')
    await navigateTo(impersonatedId ? `/admin/users/${encodeURIComponent(impersonatedId)}` : '/admin', { external: true })
  }
  catch (error) {
    toast.add({ title: 'Could not stop impersonating', description: error instanceof Error ? error.message : undefined, color: 'error' })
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
    :title="`You are impersonating ${user?.name || user?.email}. Actions you take are performed as this user.`"
    :actions="[{ label: 'Stop impersonating', icon: 'i-lucide-log-out', color: 'neutral', variant: 'solid', loading: stopping, onClick: stop }]"
  />
</template>
