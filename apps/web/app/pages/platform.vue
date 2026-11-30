<script setup lang="ts">
import { fileUrl, type StoredFile } from '#framework/files-types'

useHead({ title: 'Platform services' })

const { loggedIn, fetchSession } = useAuth()
await fetchSession()

const file = ref<StoredFile | null>(null)

async function flashAndReload(): Promise<void> {
  await $fetch('/api/demo/flash', { method: 'POST' })
  // A full reload: the toast comes from the cookie during SSR.
  window.location.reload()
}

const now = new Date('2026-11-30T12:00:00Z')
const samples = [
  ['naturaltime(5 minutes ago)', naturaltime(new Date(now.getTime() - 5 * 60_000), now)],
  ['naturaltime(26 hours ago)', naturaltime(new Date(now.getTime() - 26 * 3600_000), now)],
  ['naturalday(yesterday)', naturalday(new Date(now.getTime() - 24 * 3600_000), now)],
  ['intcomma(1234567)', intcomma(1234567)],
  ['intword(1200000000)', intword(1200000000)],
  ['filesizeformat(4300000)', filesizeformat(4300000)],
  ['`vote${pluralize(2)}`', `vote${pluralize(2)}`],
  ['truncatewords(…, 3)', truncatewords('Knit is a batteries-included framework', 3)],
  ['ordinal(22)', ordinal(22)],
] as const
</script>

<template>
  <UContainer class="space-y-6 py-12">
    <div class="flex items-center justify-between">
      <h1 class="text-3xl font-bold text-highlighted">
        Platform services
      </h1>
      <UButton to="/" color="neutral" variant="link" icon="i-lucide-arrow-left" label="Home" />
    </div>

    <UCard>
      <template #header>
        Messages
      </template>
      <div class="flex flex-wrap gap-2">
        <UButton icon="i-lucide-bell" label="Flash from the server and reload" @click="flashAndReload" />
        <UButton color="neutral" variant="outline" label="Client-side toast" @click="useFlash().show({ type: 'info', title: 'Hello from useFlash()' })" />
      </div>
    </UCard>

    <UCard>
      <template #header>
        File upload
      </template>
      <div v-if="loggedIn" class="space-y-3">
        <KnitFileInput v-model="file" accept="image/*,application/pdf,text/plain" description="PNG, JPG, PDF or text, up to 10 MB" />
        <pre v-if="file" class="overflow-x-auto rounded bg-elevated p-3 text-xs">{{ file }}</pre>
        <ULink v-if="file" :to="fileUrl(file)" external target="_blank" class="text-sm">
          Open {{ file.name }}
        </ULink>
      </div>
      <p v-else class="text-muted">
        <ULink to="/admin/login" class="text-primary">Sign in</ULink> to upload files.
      </p>
    </UCard>

    <UCard>
      <template #header>
        Humanize
      </template>
      <dl class="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        <template v-for="[label, value] in samples" :key="label">
          <dt class="font-mono text-muted">
            {{ label }}
          </dt>
          <dd class="text-highlighted">
            {{ value }}
          </dd>
        </template>
      </dl>
    </UCard>

    <UCard>
      <template #header>
        Sitemaps &amp; feeds
      </template>
      <div class="flex flex-wrap gap-2">
        <UButton to="/sitemap.xml" external target="_blank" color="neutral" variant="outline" icon="i-lucide-map" label="sitemap.xml" />
        <UButton to="/blog/feed.xml" external target="_blank" color="neutral" variant="outline" icon="i-lucide-rss" label="RSS" />
        <UButton to="/blog/atom.xml" external target="_blank" color="neutral" variant="outline" icon="i-lucide-rss" label="Atom" />
        <UButton to="/blog" color="neutral" variant="outline" icon="i-lucide-newspaper" label="Blog" />
      </div>
    </UCard>
  </UContainer>
</template>
