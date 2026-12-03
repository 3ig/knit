import { and, count, desc, eq } from 'drizzle-orm'

/**
 * Data for the admin's Insights page (app/pages/admin/blog-insights.vue): the most commented posts
 * and posts per category. The page is linked only for `blog.view_post`; the endpoint checks it too.
 * Raw reads of a soft-delete model: `notDeletedWhere(post)` keeps posts in the trash out of both.
 */
export default defineEventHandler(async (event) => {
  await requirePermission(event, 'blog.view_post')
  const db = useDB()
  const { post, comment, category } = tables
  const [topPosts, categories] = await Promise.all([
    db.select({ id: post.id, title: post.title, comments: count(comment.id) })
      .from(post)
      .leftJoin(comment, eq(comment.postId, post.id))
      .where(notDeletedWhere(post))
      .groupBy(post.id)
      .orderBy(desc(count(comment.id)), desc(post.id))
      .limit(5),
    db.select({ id: category.id, name: category.name, posts: count(post.id) })
      .from(category)
      .leftJoin(post, and(eq(post.categoryId, category.id), notDeletedWhere(post)))
      .groupBy(category.id)
      .orderBy(desc(count(post.id)), category.name),
  ])
  return { topPosts, categories }
})
