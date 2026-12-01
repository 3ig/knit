<script setup lang="ts">
defineProps<{ eyebrow: string, title: string }>()
</script>

<template>
  <div class="max-w-3xl">
    <p class="font-mono text-xs font-medium tracking-widest text-primary uppercase">
      {{ eyebrow }}
    </p>
    <h2 class="mt-3 text-3xl font-semibold text-balance text-highlighted sm:text-4xl lg:text-[2.75rem] lg:leading-[1.1]">
      {{ title }}
    </h2>
    <div v-if="$slots['default']" class="mt-5 space-y-4 text-lg text-pretty text-muted">
      <slot />
    </div>
  </div>
</template>
