/**
 * Example tasks. Task files run both in the Nitro server and in `pnpm manage worker` /
 * `pnpm manage runtask`, so they use `ctx.db` and explicit imports instead of Nitro auto-imports.
 *
 *   enqueue('blog.word-count', { postId: 1 })            // from any server route
 *   pnpm manage runtask blog.word-count --payload '{"postId":1}'
 */
import { and, count, eq } from 'drizzle-orm'
import { notDeletedWhere } from '@knit-framework/core/models'
import { defineTask } from '@knit-framework/core/tasks'
import { post } from '../database/schema'

export interface WordCountPayload {
  postId: number
}

export const wordCount = defineTask({
  name: 'blog.word-count',
  description: 'Counts the words in a blog post.',
  async run(payload: WordCountPayload, ctx) {
    const [row] = await ctx.db
      .select({ title: post.title, body: post.body })
      .from(post)
      .where(and(eq(post.id, payload.postId), notDeletedWhere(post)))
    if (!row) throw new Error(`Post ${payload.postId} does not exist.`)
    const words = row.body.trim().split(/\s+/).filter(Boolean).length
    ctx.log(`"${row.title}" has ${words} word(s)`)
    return { postId: payload.postId, title: row.title, words }
  },
})

/** Scheduled: the worker (or Nitro's scheduler, while the server runs) enqueues it every 5 minutes. */
export const blogStats = defineTask({
  name: 'blog.stats',
  description: 'Logs published/draft post counts.',
  schedule: '*/5 * * * *',
  maxAttempts: 1,
  async run(_payload: Record<string, never>, ctx) {
    const rows = await ctx.db
      .select({ published: post.published, total: count() })
      .from(post)
      .where(notDeletedWhere(post))
      .groupBy(post.published)
    const stats = {
      published: rows.find(r => r.published)?.total ?? 0,
      drafts: rows.find(r => !r.published)?.total ?? 0,
    }
    ctx.log(`${stats.published} published, ${stats.drafts} draft(s)`)
    return stats
  },
})
