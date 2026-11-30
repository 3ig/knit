import { desc, eq } from 'drizzle-orm'

/** Published posts with category + author, via the merged, typed schema. */
export default defineEventHandler(async () => {
  const db = useDB()
  return db.query.post.findMany({
    where: eq(tables.post.published, true),
    orderBy: desc(tables.post.publishedAt),
    with: {
      category: { columns: { id: true, name: true, slug: true } },
      author: { columns: { id: true, name: true } },
    },
  })
})
