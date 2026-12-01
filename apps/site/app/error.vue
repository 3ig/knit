<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const notFound = computed(() => props.error.statusCode === 404)

useSeoMeta({ title: () => (notFound.value ? 'Page not found · Knit' : 'Something went wrong · Knit'), robots: 'noindex' })
</script>

<template>
  <UApp>
    <UHeader to="/" title="Knit">
      <template #title>
        <AppLogo />
      </template>
      <template #right>
        <UColorModeButton />
      </template>
    </UHeader>
    <UMain>
      <UContainer class="flex min-h-[70vh] flex-col items-center justify-center gap-6 py-24 text-center">
        <p class="font-mono text-sm font-medium text-primary">
          {{ error.statusCode }}
        </p>
        <h1 class="text-4xl font-semibold text-highlighted sm:text-5xl">
          {{ notFound ? 'A dropped stitch.' : 'Something went wrong.' }}
        </h1>
        <p class="max-w-md text-muted">
          {{ notFound ? 'This page does not exist, or it moved. The guides are all in the documentation.' : error.statusMessage }}
        </p>
        <div class="flex flex-wrap justify-center gap-3">
          <UButton label="Back to the start" size="lg" @click="clearError({ redirect: '/' })" />
          <UButton label="Documentation" size="lg" color="neutral" variant="subtle" @click="clearError({ redirect: '/docs' })" />
        </div>
      </UContainer>
    </UMain>
  </UApp>
</template>
