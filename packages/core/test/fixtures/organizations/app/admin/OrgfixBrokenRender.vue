<script setup lang="ts">
/** A dashboard card that throws while it renders, on the server and in the browser. */
function explode(): string {
  throw new Error('orgfix render failure')
}
</script>

<template>
  <p>{{ explode() }}</p>
</template>
