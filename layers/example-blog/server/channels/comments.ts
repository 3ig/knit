/**
 * Live comments for one post (Django Channels: a consumer joined to a group per post).
 * `server/database/schema.ts` broadcasts comment writes here with `broadcastModel`.
 *
 * Anyone may listen, but moderation still applies to what each subscriber receives:
 * - moderators (`blog.change_comment`) get every event;
 * - authors get events about their own pending comments;
 * - everyone else only hears about approved comments. A comment that is unapproved again reaches
 *   them as `deleted` (just its id), so it disappears from their page too.
 */
import { defineChannel } from '@knit-framework/core/realtime'

const MODERATE = 'blog.change_comment'

interface CommentEvent {
  id: number
  authorId: string
  approved: boolean
}

function isCommentEvent(value: unknown): value is CommentEvent {
  if (typeof value !== 'object' || value === null) return false
  const v: Partial<Record<keyof CommentEvent, unknown>> = value
  return typeof v.id === 'number' && typeof v.authorId === 'string' && typeof v.approved === 'boolean'
}

export const postComments = defineChannel('comments:post:{id}', {
  description: 'Comment created/updated/deleted events for one post',
  authorize: ctx => /^\d+$/.test(ctx.params['id'] ?? ''),
  filter(message, ctx) {
    if (ctx.can(MODERATE)) return true
    if (!isCommentEvent(message.data)) return false
    const comment = message.data
    if (comment.approved || (ctx.user && comment.authorId === ctx.user.id)) return true
    // Never seen by this visitor while pending: nothing to announce.
    if (message.event === 'created') return false
    return { event: 'deleted', data: { id: comment.id } }
  },
})
