import { sitemapModules } from '#framework/sitemaps'
import { collectSitemaps, renderSitemap, type SitemapEntry } from '../lib/sitemap'

/** `/sitemap.xml`: every layer's `server/sitemaps/*.ts` merged into one urlset. */
export default defineEventHandler(async (event) => {
  const sections = collectSitemaps(sitemapModules)
  const entries: SitemapEntry[] = []
  for (const section of sections) entries.push(...await section.urls(event))
  setResponseHeaders(event, {
    'Content-Type': 'application/xml; charset=utf-8',
    'Cache-Control': 'public, max-age=300',
  })
  return renderSitemap(entries, getSiteUrl(event))
})
