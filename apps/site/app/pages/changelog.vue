<script setup lang="ts">
const { data: page } = await useAsyncData('changelog', () => queryCollection('changelog').first())
if (!page.value) throw createError({ statusCode: 404, statusMessage: 'Page not found', fatal: true })

const description = 'Every notable change to Knit, release by release.'
usePageSeo({ title: 'Changelog', description, path: '/changelog' })
</script>

<template>
  <UContainer>
    <UPage v-if="page">
      <UPageHeader title="Changelog" :description="description">
        <template #links>
          <UButton label="Releases on GitHub" :to="`${GITHUB_URL}/releases`" target="_blank" icon="i-simple-icons-github" color="neutral" variant="subtle" />
        </template>
      </UPageHeader>

      <UPageBody>
        <ContentRenderer :value="page" />
      </UPageBody>

      <template v-if="page.body.toc?.links.length" #right>
        <UContentToc :links="page.body.toc.links" title="Releases" highlight />
      </template>
    </UPage>
  </UContainer>
</template>
