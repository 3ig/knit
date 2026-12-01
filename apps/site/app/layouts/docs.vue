<script setup lang="ts">
const navigation = inject(navigationKey)
</script>

<template>
  <UContainer>
    <UPage>
      <template #left>
        <UPageAside>
          <UContentNavigation v-if="navigation" :navigation="navigation" :collapsible="false" highlight :ui="{ linkTitle: 'whitespace-normal' }" />
        </UPageAside>
      </template>

      <slot />
    </UPage>
  </UContainer>
</template>
