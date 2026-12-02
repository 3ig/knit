import { and, desc, eq } from 'drizzle-orm'

/** Blog section of `/sitemap.xml`: the index plus every published post. */
export default defineSitemap(async () => {
  const posts = await useDB().query.post.findMany({
    where: and(eq(tables.post.published, true), notDeletedWhere(tables.post)),
    orderBy: desc(tables.post.publishedAt),
    columns: { slug: true, updatedAt: true },
  })
  return [
    { loc: '/blog', changefreq: 'daily', priority: 0.8 },
    ...posts.map(p => ({ loc: `/blog/${p.slug}`, lastmod: p.updatedAt, changefreq: 'weekly' as const })),
  ]
})
