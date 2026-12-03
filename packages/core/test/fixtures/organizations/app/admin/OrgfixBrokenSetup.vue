<script setup lang="ts">
/** A dashboard card that throws while it is set up. */
const settings: { title?: { text: string } } = {}
const title = settings.title!.text
</script>

<template>
  <p>{{ title }}</p>
</template>
