/**
 * Sitemaps (Django `django.contrib.sitemaps`). Each layer's `server/sitemaps/*.ts` exports
 * `defineSitemap(...)`; `/sitemap.xml` merges them. Framework-agnostic rendering.
 */
import type { H3Event } from 'h3'

export type ChangeFrequency = 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never'

export interface SitemapUrl {
  /** Absolute URL or a path (resolved against the site URL). */
  loc: string
  lastmod?: Date | string | null
  changefreq?: ChangeFrequency
  /** 0.0 – 1.0 */
  priority?: number
}

export type SitemapEntry = string | SitemapUrl

export type SitemapSource = (event: H3Event) => SitemapEntry[] | Promise<SitemapEntry[]>

export interface KnitSitemap {
  readonly kind: 'knit-sitemap'
  readonly urls: SitemapSource
}

/**
 * Defines a sitemap section:
 * ```ts
 * export default defineSitemap(async () => (await useDB().query.post.findMany()).map(p => ({ loc: `/blog/${p.slug}`, lastmod: p.updatedAt })))
 * ```
 */
export function defineSitemap(urls: SitemapSource): KnitSitemap {
  return { kind: 'knit-sitemap', urls }
}

export function isKnitSitemap(value: unknown): value is KnitSitemap {
  return !!value && typeof value === 'object' && (value as { kind?: unknown }).kind === 'knit-sitemap'
}

/** Every sitemap exported by the discovered modules. */
export function collectSitemaps(modules: Record<string, Record<string, unknown>>): KnitSitemap[] {
  const found = new Set<KnitSitemap>()
  for (const mod of Object.values(modules)) {
    for (const value of Object.values(mod)) if (isKnitSitemap(value)) found.add(value)
  }
  return [...found]
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export function absoluteUrl(loc: string, base: string): string {
  return new URL(loc, base.endsWith('/') ? base : `${base}/`).href
}

function isoDate(value: Date | string): string | null {
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

/** Sitemaps are capped at 50,000 URLs by the protocol. */
export const SITEMAP_MAX_URLS = 50_000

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
