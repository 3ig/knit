<script setup lang="ts">
const navigation = inject(navigationKey)
const route = useRoute()
/**
 * The section the page is in (`errors`, `reference`, …). The sidebar opens that section when it
 * mounts, so it remounts when you move to a page in another section.
 */
const section = computed(() => {
  const sections = (navigation?.value ?? []).flatMap(group => group.children ?? []).filter(item => item.children?.length).map(item => item.path)
  return sections.find(path => route.path === path || route.path.startsWith(`${path}/`)) ?? ''
})
</script>

<template>
  <UContainer>
    <UPage>
      <template #left>
        <UPageAside>
          <UContentNavigation v-if="navigation" :key="section" :navigation="navigation" highlight :ui="{ linkTitle: 'whitespace-normal' }" />
        </UPageAside>
      </template>

      <slot />
    </UPage>
  </UContainer>
</template>
