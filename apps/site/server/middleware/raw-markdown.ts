// `/docs/<slug>.md`: a guide's Markdown (agents prefer it to HTML), sections included
// (`/docs/reference/models.md`). A middleware rather than a route file, because a `/docs/**`
// server route would shadow the guide pages themselves.
export default defineEventHandler(async (event) => {
  const slug = /\/docs\/([\w-]+(?:\/[\w.-]+)*)\.md$/.exec(event.path.split('?')[0] ?? '')?.[1]
  if (!slug) return
  const guide = await readGuide(slug)
  if (!guide) throw createError({ statusCode: 404, statusMessage: 'Guide not found' })
  setResponseHeader(event, 'content-type', 'text/markdown; charset=utf-8')
  return guide.markdown
})
