/**
 * `POST { postId }`: enqueues the `blog.word-count` task and flashes the outcome (a toast on the
 * next page, or right away via `useFlash().check()`). With the immediate backend the result is ready now.
 */
export default defineEventHandler(async (event) => {
  await requireAuth(event)
  const body = await readBody<{ postId?: unknown }>(event)
  const postId = Number(body?.postId)
  if (!Number.isInteger(postId) || postId < 1) throw createError({ statusCode: 400, statusMessage: 'Expected { postId: number }' })

  const task = await enqueue('blog.word-count', { postId })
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
  return task
})
