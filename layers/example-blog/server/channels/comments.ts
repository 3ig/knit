/**
 * Live comments for one post.
 * `server/database/schema.ts` broadcasts comment writes here with `broadcastModel`.
 *
 * Anyone may listen. Moderation is the comment model's row-level policy, which model broadcasts
 * apply per subscriber: moderators get every event, authors their own pending comments, everyone
 * else approved comments. A comment that is unapproved again reaches the others as `deleted` (just
 * its id), so it disappears from their page too. No `filter` needed here.
 */
import { defineChannel } from '@knit-framework/core/realtime'

export const postComments = defineChannel('comments:post:{id}', {
  description: 'Comment created/updated/deleted events for one post',
  // `ctx.params` is typed from the pattern: `{ id: string }`.
  authorize: ctx => /^\d+$/.test(ctx.params.id),
})
