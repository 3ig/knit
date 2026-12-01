/**
 * Sitemaps. Each layer's `server/sitemaps/*.ts` exports
 * `defineSitemap(...)`; `/sitemap.xml` merges them. Framework-agnostic rendering.
 */

/**
 * The request a sitemap source is called with. Inside Nitro it is the full h3 event; it is
 * declared structurally here so this module needs no h3 import.
 */
export interface SitemapEvent {
  /** Request path, including the query string. */
  path: string
  /** Request headers. */
  headers: Headers
}

/** How often a page is likely to change (the sitemap `<changefreq>` hint). */
export type ChangeFrequency = 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never'

/** One sitemap entry with its optional hints. */
export interface SitemapUrl {
  /** Absolute URL or a path (resolved against the site URL). */
  loc: string
  /** Last modification time (`<lastmod>`); invalid dates are left out. */
  lastmod?: Date | string | null
  /** How often the page changes (`<changefreq>`). */
  changefreq?: ChangeFrequency
  /** Relative priority from 0.0 to 1.0 (`<priority>`); clamped to that range. */
  priority?: number
}

/** A sitemap entry: a URL or path, or a `SitemapUrl` with hints. */
export type SitemapEntry = string | SitemapUrl

/** What `defineSitemap()` takes: a function of the request that returns the entries. */
export type SitemapSource = (event: SitemapEvent) => SitemapEntry[] | Promise<SitemapEntry[]>

/** A sitemap section made by `defineSitemap()`. */
export interface KnitSitemap {
  /** Always `'knit-sitemap'`; how Knit recognises sitemap exports. */
  readonly kind: 'knit-sitemap'
  /** The function that returns the section's entries. */
  readonly urls: SitemapSource
}

/**
 * Defines a sitemap section. Export it from a layer's `server/sitemaps/*.ts`; `/sitemap.xml`
 * merges every section. Relative `loc`s resolve against the site URL.
 * @example
 * // layers/blog/server/sitemaps/blog.ts
 * export default defineSitemap(async () => [
 *   { loc: '/blog', changefreq: 'daily' },
 *   ...(await useDB().query.post.findMany()).map(p => ({ loc: `/blog/${p.slug}`, lastmod: p.updatedAt })),
 * ])
 */
export function defineSitemap(urls: SitemapSource): KnitSitemap {
  return { kind: 'knit-sitemap', urls }
}

/**
 * True when `value` was made by `defineSitemap()`.
 * @internal
 */
export function isKnitSitemap(value: unknown): value is KnitSitemap {
  return !!value && typeof value === 'object' && (value as { kind?: unknown }).kind === 'knit-sitemap'
}

/**
 * Every sitemap exported by the discovered modules.
 * @internal
 */
export function collectSitemaps(modules: Record<string, Record<string, unknown>>): KnitSitemap[] {
  const found = new Set<KnitSitemap>()
  for (const mod of Object.values(modules)) {
    for (const value of Object.values(mod)) if (isKnitSitemap(value)) found.add(value)
  }
  return [...found]
}

/** Escapes `& < > " '` for use in XML text and attribute values. */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** Resolves `loc` (an absolute URL or a path) against `base`. */
export function absoluteUrl(loc: string, base: string): string {
  return new URL(loc, base.endsWith('/') ? base : `${base}/`).href
}

function isoDate(value: Date | string): string | null {
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

/** Sitemaps are capped at 50,000 URLs by the protocol. */
export const SITEMAP_MAX_URLS = 50_000

/**
 * Renders entries as a sitemap XML document: relative URLs resolved against `base`, duplicates
 * dropped, at most `SITEMAP_MAX_URLS` entries.
 */
export function renderSitemap(entries: readonly SitemapEntry[], base: string): string {
  const seen = new Set<string>()
  const urls: string[] = []
  for (const entry of entries) {
    const item: SitemapUrl = typeof entry === 'string' ? { loc: entry } : entry
    const loc = absoluteUrl(item.loc, base)
    if (seen.has(loc)) continue
    seen.add(loc)
    const parts = [`<loc>${escapeXml(loc)}</loc>`]
    const lastmod = item.lastmod ? isoDate(item.lastmod) : null
    if (lastmod) parts.push(`<lastmod>${lastmod}</lastmod>`)
    if (item.changefreq) parts.push(`<changefreq>${item.changefreq}</changefreq>`)
    if (item.priority !== undefined) parts.push(`<priority>${Math.min(1, Math.max(0, item.priority)).toFixed(1)}</priority>`)
    urls.push(`  <url>${parts.join('')}</url>`)
    if (urls.length >= SITEMAP_MAX_URLS) break
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n')
}
