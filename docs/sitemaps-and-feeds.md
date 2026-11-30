# Sitemaps & feeds

`/sitemap.xml` and RSS/Atom feeds generated from your models.

```ts
// layers/blog/server/sitemaps/blog.ts → merged into /sitemap.xml
export default defineSitemap(async () => [
  { loc: '/blog', changefreq: 'daily' },
  ...(await useDB().query.post.findMany()).map(p => ({ loc: `/blog/${p.slug}`, lastmod: p.updatedAt })),
])
```

```ts
// layers/blog/server/routes/blog/feed.xml.ts (RSS 2.0); atom.xml.ts serves Atom
export default defineFeed({
  title: 'Blog', link: '/blog',
  items: async () => posts.map(p => ({ title: p.title, link: `/blog/${p.slug}`, date: p.publishedAt })),
})
```

Relative URLs resolve against `NUXT_KNIT_SITE_URL`, then `NUXT_BETTER_AUTH_URL`, then the request (`getSiteUrl(event)`).

## See also

- [Configuration](configuration.md)
