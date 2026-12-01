<script setup lang="ts">
definePageMeta({ layout: 'docs' })

const { data: guides } = await useGuides()
const groups = computed(() => groupGuides(guides.value))

const description = 'Guides for every part of Knit. New here? Start with Getting started: it installs Knit and walks you through your first app.'
usePageSeo({ title: 'Documentation', description, path: '/docs' })
</script>

<template>
  <UPage>
    <UPageHeader title="Documentation" :description="description">
      <template #links>
        <UButton label="Getting started" to="/docs/getting-started" trailing-icon="i-lucide-arrow-right" />
      </template>
    </UPageHeader>

    <UPageBody>
      <section v-for="group in groups" :key="group.title" class="space-y-4">
        <h2 class="flex items-center gap-2 text-2xl font-semibold text-highlighted">
          <UIcon :name="group.icon" class="size-5 text-primary" />
          {{ group.title }}
        </h2>
        <UPageGrid class="lg:grid-cols-2 xl:grid-cols-3">
          <UPageCard
            v-for="guide in group.items"
            :key="guide.slug"
            :title="guide.title"
            :description="guide.description"
            :to="guide.path"
            variant="subtle"
            :ui="{ description: 'line-clamp-3' }"
          />
        </UPageGrid>
      </section>
    </UPageBody>
  </UPage>
</template>
