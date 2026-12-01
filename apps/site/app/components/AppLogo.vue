<script setup lang="ts">
const asset = useAsset()
</script>

<template>
  <span class="flex items-center gap-2.5">
    <img :src="asset('logo.svg')" alt="" width="28" height="28" class="size-7">
    <span class="font-display text-xl font-semibold tracking-tight text-highlighted">Knit</span>
  </span>
</template>
