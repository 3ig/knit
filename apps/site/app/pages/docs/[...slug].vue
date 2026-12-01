<script setup lang="ts">
import type { ContentSurroundLink } from '@nuxt/ui'

definePageMeta({ layout: 'docs' })

const route = useRoute()
// From the parameter, not `route.path`: static hosts add a trailing slash to the URL.
// `reference/models` for a page in a section.
const slug = computed(() => {
  const param = route.params['slug']
  return (Array.isArray(param) ? param : [param]).filter(Boolean).join('/')
})
const path = computed(() => `/docs/${slug.value}`)
const asset = useAsset()
const { docs } = useRuntimeConfig().public
/** Older releases' pages can't be edited: they link to the file at the release's tag instead. */
const source = computed(() => docs.channel === 'old'
  ? { label: 'View on GitHub', icon: 'i-lucide-file-code', to: `${GITHUB_URL}/blob/${docs.ref}/${page.value?.stem}.md` }
  : { label: 'Edit on GitHub', icon: 'i-lucide-pencil', to: `${GITHUB_URL}/edit/main/${page.value?.stem}.md` })

// By stem (the file path, case kept): Content lowercases `path`, and error pages are `errors/KNIT_E1203`.
const { data: page } = await useAsyncData(`guide-${slug.value}`, async () =>
  await queryCollection('docs').where('stem', '=', `docs/${slug.value}`).first()
  ?? await queryCollection('docs').where('stem', '=', `docs/${slug.value}/index`).first(), { watch: [slug] })
if (!page.value) throw createError({ statusCode: 404, statusMessage: 'Page not found', fatal: true })

const { data: guides } = await useGuides()
/** The page's top-level ancestor: the guide itself, or the section it is in. */
const topSlug = computed(() => slug.value.split('/')[0] ?? slug.value)
const section = computed(() => {
  const parent = sectionOf(slug.value)
  return parent ? guides.value.find(guide => guide.slug === parent) : undefined
})
const group = computed(() => groupGuides(guides.value).find(g => g.items.some(guide => guide.slug === topSlug.value)))
/** `[previous, next]` by position; a missing neighbour is a hole in the array. */
const surround = computed(() => {
  const [previous, next] = surroundGuides(guides.value, slug.value)
  const links: ContentSurroundLink[] = []
  if (previous) links[0] = { title: previous.title, description: previous.description, path: previous.path }
  if (next) links[1] = { title: next.title, description: next.description, path: next.path }
  return links
})

usePageSeo({ title: page.value.title, description: page.value.description, path: path.value })
</script>

<template>
  <UPage v-if="page">
    <UPageHeader :title="page.title" :headline="section?.title ?? group?.title" />

    <UPageBody>
      <ContentRenderer :value="page" />

      <USeparator />

      <div class="flex flex-wrap items-center justify-between gap-3 text-sm">
        <UButton
          :label="source.label"
          :icon="source.icon"
          :to="source.to"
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
