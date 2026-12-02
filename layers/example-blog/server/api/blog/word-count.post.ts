import { defineEndpoint, z } from '@knit-framework/core/endpoints'

/**
 * `POST { postId }`: enqueues the `blog.word-count` task and flashes the outcome (a toast on the
 * next page, or right away via `useFlash().check()`). With the immediate backend the result is ready now.
 *
 * `defineEndpoint` checks the permission, validates the body (422 with `data.issues` otherwise)
 * and lists the route in /api/r/openapi.json.
 */
export default defineEndpoint({
  summary: 'Count the words in a post',
  description: 'Enqueues the `blog.word-count` task. With the immediate task backend, the result is in the response.',
  permission: 'authenticated',
  body: z.object({ postId: z.coerce.number().int().positive() }),
  response: z.object({
    id: z.string().nullable().describe('Queue row id (null with the immediate backend).'),
    status: z.enum(['pending', 'running', 'succeeded', 'failed']),
    result: z.object({ postId: z.number(), title: z.string(), words: z.number() }).nullable(),
  }),
  handler: async ({ event, body }) => {
    const task = await enqueue('blog.word-count', { postId: body.postId })
    // `task.result` is typed from the task's `run()` (see server/tasks/blog.ts).
    if (task.status === 'succeeded' && task.result) {
      const { words, title } = task.result
      flash(event, { type: 'success', title: `${intcomma(words)} word${pluralize(words)}`, description: `in “${title}”` })
    }
    else if (task.status === 'failed') {
      const description = task.error?.split('\n')[0]
      flash(event, { type: 'error', title: 'Word count failed', ...(description !== undefined ? { description } : {}) })
    }
    else {
      flash(event, { type: 'info', title: 'Word count queued', description: `Task ${task.id}` })
    }
    return { id: task.id, status: task.status, result: task.result ?? null }
  },
})
