<script setup lang="ts">
import { fileUrl } from '#framework/files-types'
import { resourceParseError } from '#framework/resources-types'
import type { comment } from '../../../server/database/schema'

const route = useRoute()
const slug = computed(() => String(route.params.slug))
const { data: post, error } = await useFetch(() => `/api/blog/posts/${slug.value}`)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Post not found', fatal: true })

useHead({ title: () => post.value?.title ?? 'Post' })

// Comments come from the public `comments` resource (layers/example-blog/server/resources/comments.ts):
// visitors see approved comments, authors also their own pending ones.
const { user, loggedIn, ready, fetchSession } = useAuth()
if (!ready.value) await fetchSession()

const comments = useResource<typeof comment, { author: { id: string, name: string } }>('comments')
const { items, total, refresh } = comments.list({
  key: `blog-comments:${slug.value}`,
  filters: () => ({ postId: post.value?.id }),
  perPage: 50,
})

const toast = useToast()
const editing = ref<number | null>(null)
const removing = ref<number | null>(null)

async function onSaved(_row: Record<string, unknown>, created: boolean): Promise<void> {
  editing.value = null
  await refresh()
  toast.add({
    title: created ? 'Thanks for your comment' : 'Comment updated',
    description: created ? 'It will appear for everyone once a moderator approves it.' : undefined,
    color: 'success',
    icon: 'i-lucide-check',
  })
}

async function remove(id: number): Promise<void> {
  removing.value = id
  try {
    await comments.remove(id)
    await refresh()
    toast.add({ title: 'Comment deleted', color: 'neutral', icon: 'i-lucide-trash-2' })
  }
  catch (e) {
    toast.add({ title: 'Could not delete the comment', description: resourceParseError(e).message, color: 'error' })
  }
  finally {
    removing.value = null
  }
}

const loginUrl = computed(() => `/accounts/login?redirect=${encodeURIComponent(route.fullPath)}`)
</script>

<template>
  <UContainer v-if="post" class="space-y-6 py-12">
    <UButton to="/blog" icon="i-lucide-arrow-left" color="neutral" variant="link" label="All posts" class="px-0" />
    <article class="space-y-4">
      <img
        v-if="post.cover"
        :src="fileUrl(post.cover)"
        :alt="post.title"
        class="aspect-[2/1] w-full rounded-lg object-cover"
      >
      <h1 class="text-3xl font-bold text-highlighted">
        {{ post.title }}
      </h1>
      <p class="text-sm text-muted">
        <span v-if="post.publishedAt">{{ naturalday(post.publishedAt) }}</span>
        <span v-if="post.author"> · {{ post.author.name }}</span>
        <span v-if="post.category"> · {{ post.category.name }}</span>
      </p>
      <p class="whitespace-pre-line text-default">
        {{ post.body }}
      </p>
    </article>

    <USeparator />

    <section class="space-y-6" aria-labelledby="comments-heading">
      <h2 id="comments-heading" class="text-xl font-semibold text-highlighted">
        Comments <span class="text-muted">({{ total }})</span>
      </h2>

      <ul v-if="items.length" class="space-y-4">
        <li v-for="c in items" :key="c.id" class="space-y-2 rounded-lg border border-default bg-elevated/40 p-4">
          <div class="flex flex-wrap items-center gap-2 text-sm">
            <UAvatar :alt="c.author.name" size="xs" />
            <span class="font-medium text-highlighted">{{ c.author.name }}</span>
            <span class="text-muted">· <NuxtTime :datetime="c.createdAt" relative /></span>
            <UBadge v-if="!c.approved" color="warning" variant="subtle" size="sm" label="Awaiting moderation" />
            <div v-if="user && c.authorId === user.id && editing !== c.id" class="ms-auto flex gap-1">
              <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-pencil" label="Edit" @click="editing = c.id" />
              <UButton
                size="xs"
                color="error"
                variant="ghost"
                icon="i-lucide-trash-2"
                label="Delete"
                :loading="removing === c.id"
                @click="remove(c.id)"
              />
            </div>
          </div>
          <KnitModelForm
            v-if="editing === c.id"
            resource="comments"
            :id="c.id"
            :fields="['body']"
            hide-labels
            cancelable
            @saved="onSaved"
            @cancel="editing = null"
          />
          <p v-else class="whitespace-pre-line text-default">
            {{ c.body }}
          </p>
        </li>
      </ul>
      <p v-else class="text-sm text-muted">
        No comments yet.
      </p>

      <div class="space-y-3">
        <h3 class="font-medium text-highlighted">
          Leave a comment
        </h3>
        <KnitModelForm
          v-if="loggedIn"
          resource="comments"
          :initial="{ postId: post.id }"
          :fields="['body']"
          :placeholders="{ body: 'Share your thoughts…' }"
          :labels="{ create: 'Post comment' }"
          hide-labels
          @saved="onSaved"
        />
        <UAlert
          v-else
          color="neutral"
          variant="subtle"
          icon="i-lucide-message-square"
          title="Sign in to join the conversation."
          :actions="[{ label: 'Sign in', to: loginUrl, color: 'neutral', variant: 'outline' }]"
        />
      </div>
    </section>
  </UContainer>
</template>
