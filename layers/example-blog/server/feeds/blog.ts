import { and, desc, eq } from 'drizzle-orm'

/** Shared by the RSS (`/blog/feed.xml`) and Atom (`/blog/atom.xml`) routes. */
export const blogFeed = {
  title: 'Knit blog',
  link: '/blog',
  description: 'Latest posts from the example blog.',
  language: 'en',
  async items() {
    const posts = await useDB().query.post.findMany({
      where: and(eq(tables.post.published, true), notDeletedWhere(tables.post)),
      orderBy: desc(tables.post.publishedAt),
      limit: 20,
      with: { author: { columns: { name: true } }, category: { columns: { name: true } } },
    })
    return posts.map(p => ({
      title: p.title,
      link: `/blog/${p.slug}`,
      description: truncatewords(p.body, 50),
      date: p.publishedAt ?? p.createdAt,
      updated: p.updatedAt,
      ...(p.author ? { author: p.author.name } : {}),
      categories: p.category ? [p.category.name] : [],
    }))
  },
} satisfies Parameters<typeof defineFeed>[0]
