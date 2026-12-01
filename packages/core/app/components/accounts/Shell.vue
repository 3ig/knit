<script setup lang="ts">
/** Centered frame shared by the `/accounts/**` pages. */
withDefaults(defineProps<{ wide?: boolean }>(), { wide: false })
</script>

<template>
  <div class="relative flex min-h-dvh flex-col items-center justify-center bg-default px-4 py-12">
    <div
      aria-hidden="true"
      class="pointer-events-none absolute inset-x-0 top-0 h-96 bg-linear-to-b from-primary/10 to-transparent"
    />
    <div class="absolute inset-x-4 top-4 flex items-center justify-between">
      <UButton to="/" icon="i-lucide-arrow-left" :label="$t('knit.accounts.home')" color="neutral" variant="ghost" size="sm" />
      <div class="flex items-center gap-1">
        <KnitLocaleSelect />
        <UTooltip :text="$t('knit.common.toggleColorMode')">
          <UColorModeButton />
        </UTooltip>
      </div>
    </div>
    <div class="relative w-full" :class="wide ? 'max-w-2xl' : 'max-w-sm'">
      <UCard :ui="{ body: 'sm:p-8' }">
        <slot />
      </UCard>
      <div v-if="$slots['footer']" class="mt-6 text-center text-sm text-muted">
        <slot name="footer" />
      </div>
    </div>
  </div>
</template>
