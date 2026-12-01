<script setup lang="ts">
/**
 * A screenshot from docs/screenshots (copied to /screenshots at build time).
 * With both `light` and `dark`, the image follows the colour mode without a flash:
 * both are in the HTML and CSS shows one.
 */
const props = defineProps<{
  light?: string
  dark?: string
  alt: string
  eager?: boolean
}>()

const asset = useAsset()
const both = computed(() => Boolean(props.light && props.dark))
const src = (name: string): string => asset(`screenshots/${name}.png`)
</script>

<template>
  <div class="shot">
    <img
      v-if="props.light"
      :src="src(props.light)"
      :alt="props.alt"
      width="2560"
      height="1600"
      :loading="props.eager ? 'eager' : 'lazy'"
      decoding="async"
      class="h-auto w-full"
      :class="both && 'dark:hidden'"
    >
    <img
      v-if="props.dark"
      :src="src(props.dark)"
      :alt="props.alt"
      width="2560"
      height="1600"
      loading="lazy"
      decoding="async"
      class="h-auto w-full"
      :class="both && 'hidden dark:block'"
    >
  </div>
</template>
