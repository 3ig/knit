import type { H3Event } from 'h3'
import { defineSitemap as define, type KnitSitemap, type SitemapSource } from '../lib/sitemap'
import { toOrigin } from '../lib/security'

/** Defines a sitemap section in a layer's `server/sitemaps/*.ts` (served at `/sitemap.xml`). */
export function defineSitemap(urls: SitemapSource): KnitSitemap {
  return define(urls)
}

/**
 * Public base URL for absolute links (sitemaps, feeds, emails): `knit.siteUrl`, then
 * NUXT_BETTER_AUTH_URL, then the current request.
 */
export function getSiteUrl(event: H3Event): string {
  const config = useKnitConfig()
  const configured = config.knit.siteUrl || config.betterAuth.url
  if (configured) return configured.replace(/\/+$/, '')
  return toOrigin(getPublicRequestURL(event).href) ?? getPublicRequestURL(event).origin
}

// Inside the server a sitemap source receives the full h3 event (e.g. for `getSiteUrl(event)`);
// the library type stays structural so it doesn't depend on h3.
declare module '../lib/sitemap' {
  interface SitemapEvent extends H3Event {}
}
