import { and, eq } from 'drizzle-orm'

/** One published post by slug (the target of the admin's "View on site"). */
export default defineEventHandler(async (event) => {
  const slug = getRouterParam(event, 'slug') ?? ''
  const found = await useDB().query.post.findFirst({
    where: and(eq(tables.post.slug, slug), eq(tables.post.published, true)),
    with: { category: { columns: { name: true } } },
  })
  if (!found) throw createError({ statusCode: 404, statusMessage: 'Post not found' })
  return found
})
