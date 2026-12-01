<script setup lang="ts">
import type { ContentSurroundLink } from '@nuxt/ui'

definePageMeta({ layout: 'docs' })

const route = useRoute()
// From the parameter, not `route.path`: static hosts add a trailing slash to the URL.
const slug = computed(() => String(route.params['slug']))
const path = computed(() => `/docs/${slug.value}`)
const asset = useAsset()

const { data: page } = await useAsyncData(`guide-${slug.value}`, () => queryCollection('docs').path(path.value).first(), { watch: [path] })
if (!page.value) throw createError({ statusCode: 404, statusMessage: 'Page not found', fatal: true })

const { data: guides } = await useGuides()
const group = computed(() => groupGuides(guides.value).find(g => g.items.some(guide => guide.slug === slug.value)))
/** `[previous, next]` by position; a missing neighbour is a hole in the array. */
const surround = computed(() => {
  const ordered = orderGuides(guides.value)
  const index = ordered.findIndex(guide => guide.slug === slug.value)
  const links: ContentSurroundLink[] = []
  const previous = ordered[index - 1]
  const next = ordered[index + 1]
  if (previous) links[0] = { title: previous.title, description: previous.description, path: previous.path }
  if (next) links[1] = { title: next.title, description: next.description, path: next.path }
  return links
})

usePageSeo({ title: page.value.title, description: page.value.description, path: path.value })
</script>

<template>
  <UPage v-if="page">
    <UPageHeader :title="page.title" :headline="group?.title" />

    <UPageBody>
      <ContentRenderer :value="page" />

      <USeparator />

      <div class="flex flex-wrap items-center justify-between gap-3 text-sm">
        <UButton
          label="Edit on GitHub"
          icon="i-lucide-pencil"
          :to="`${GITHUB_URL}/edit/main/docs/${slug}.md`"
          target="_blank"
          color="neutral"
          variant="link"
          class="px-0"
        />
        <UButton
          label="View as Markdown"
          icon="i-lucide-file-text"
          :href="asset(`docs/${slug}.md`)"
          external
          target="_blank"
          color="neutral"
          variant="link"
          class="px-0"
        />
      </div>

      <UContentSurround :surround="surround" />
    </UPageBody>

    <template v-if="page.body.toc?.links.length" #right>
      <UContentToc :links="page.body.toc.links" highlight />
    </template>
  </UPage>
</template>
