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

/**
 * Keeps the current page's link in view in the sidebar: a page deep in a long section (an error
 * code, a reference page) would otherwise sit far below the fold. Only the sidebar scrolls, never
 * the page.
 */
const { baseURL } = useRuntimeConfig().app
const aside = useTemplateRef<{ $el: HTMLElement }>('aside')
async function revealCurrent(): Promise<void> {
  await nextTick()
  const root = aside.value?.$el
  // The navigation marks the active link with a class, not aria-current: match it by path instead.
  const path = `${baseURL.replace(/\/$/, '')}${route.path}`.replace(/\/$/, '')
  const link = [...root?.querySelectorAll<HTMLAnchorElement>('a[href]') ?? []].find(a => a.pathname.replace(/\/$/, '') === path)
  if (!root || !link) return
  let scroller: HTMLElement | null = link.parentElement
  while (scroller && scroller !== root.parentElement && !(scroller.scrollHeight > scroller.clientHeight && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement
  if (!scroller || scroller === root.parentElement) return
  const offset = link.getBoundingClientRect().top - scroller.getBoundingClientRect().top
  if (offset < 0 || offset > scroller.clientHeight - link.offsetHeight) scroller.scrollTop += offset - scroller.clientHeight / 3
}
onMounted(revealCurrent)
watch(() => route.path, revealCurrent)
</script>

<template>
  <UContainer>
    <UPage>
      <template #left>
        <UPageAside ref="aside">
          <UContentNavigation v-if="navigation" :key="section" :navigation="navigation" highlight :ui="{ linkTitle: 'whitespace-normal' }" />
        </UPageAside>
      </template>

      <slot />
    </UPage>
  </UContainer>
</template>
