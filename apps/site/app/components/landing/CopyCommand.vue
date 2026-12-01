<script setup lang="ts">
const props = defineProps<{ command: string }>()
const { copied, copy } = useCopy()
</script>

<template>
  <div class="inline-flex max-w-full items-center gap-3 rounded-lg border border-default bg-default py-2 pr-2 pl-4 font-mono text-sm shadow-xs sm:text-base">
    <span class="select-none text-primary" aria-hidden="true">$</span>
    <code class="overflow-x-auto whitespace-nowrap text-highlighted">{{ props.command }}</code>
    <UButton
      :icon="copied ? 'i-lucide-check' : 'i-lucide-copy'"
      :aria-label="copied ? 'Copied' : 'Copy command'"
      :color="copied ? 'primary' : 'neutral'"
      variant="ghost"
      size="sm"
      @click="copy(props.command)"
    />
  </div>
</template>
