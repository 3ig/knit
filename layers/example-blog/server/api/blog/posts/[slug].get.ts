import { and, eq } from 'drizzle-orm'

/** One published post by slug. */
export default defineEventHandler(async (event) => {
  const slug = getRouterParam(event, 'slug') ?? ''
  const found = await useDB().query.post.findFirst({
    where: and(eq(tables.post.slug, slug), eq(tables.post.published, true), notDeletedWhere(tables.post)),
    with: {
      category: { columns: { id: true, name: true, slug: true } },
      author: { columns: { id: true, name: true } },
    },
  })
  if (!found) throw createError({ statusCode: 404, statusMessage: 'Post not found' })
  return found
})
