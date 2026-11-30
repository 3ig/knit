<script setup lang="ts">
const { data: health } = await useFetch('/api/_framework/health')
const { user, isAdmin, fetchSession } = useAuth()
await fetchSession()
</script>

<template>
  <UContainer class="py-12 space-y-6">
    <div class="flex items-center justify-between">
      <h1 class="text-3xl font-bold">Knit Framework</h1>
      <UButton to="/admin" icon="i-lucide-shield-check" :label="isAdmin ? 'Admin' : 'Admin login'" />
    </div>
    <UCard>
      <template #header>Kernel</template>
      <pre class="text-sm">{{ health }}</pre>
    </UCard>
    <p v-if="user">Signed in as {{ user.email }}</p>
    <p v-else class="text-muted">Not signed in.</p>
  </UContainer>
</template>
