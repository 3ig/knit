/**
 * Syndication feeds (Django `django.contrib.syndication`): RSS 2.0 and Atom 1.0 rendering.
 * Framework-agnostic; `defineFeed()` (server/utils/feeds.ts) turns a feed into a route handler.
 */
import { absoluteUrl, escapeXml } from '../sitemap'

export interface FeedItem {
  title: string
  /** Absolute URL or path. */
  link: string
  /** Summary (plain text or HTML). */
  description?: string
  /** Full content (HTML), Atom `<content>`. */
  content?: string
  /** Publication date. */
  date?: Date | string | null
  /** Last update (Atom `<updated>`); defaults to `date`. */
  updated?: Date | string | null
  /** Stable id; defaults to the absolute link. */
  guid?: string
  author?: string
  categories?: string[]
}

export interface FeedMeta {
  title: string
  /** Site/section URL (absolute or path). */
  link: string
  description?: string
  language?: string
  author?: string
}

export type FeedFormat = 'rss' | 'atom'

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function cdata(value: string): string {
  return `<![CDATA[${value.replace(/]]>/g, ']]]]><![CDATA[>')}]]>`
}

function latest(items: readonly FeedItem[]): Date {
  const dates = items.map(i => toDate(i.updated) ?? toDate(i.date)).filter((d): d is Date => !!d)
  return dates.length ? new Date(Math.max(...dates.map(d => d.getTime()))) : new Date()
}

export function renderRss(meta: FeedMeta, items: readonly FeedItem[], selfUrl: string, base: string): string {
  const out = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">',
    '<channel>',
    `  <title>${escapeXml(meta.title)}</title>`,
    `  <link>${escapeXml(absoluteUrl(meta.link, base))}</link>`,
    `  <description>${escapeXml(meta.description ?? meta.title)}</description>`,
    `  <atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml"/>`,
    `  <lastBuildDate>${latest(items).toUTCString()}</lastBuildDate>`,
  ]
  if (meta.language) out.push(`  <language>${escapeXml(meta.language)}</language>`)
  for (const item of items) {
    const link = absoluteUrl(item.link, base)
    const date = toDate(item.date)
    out.push('  <item>')
    out.push(`    <title>${escapeXml(item.title)}</title>`)
    out.push(`    <link>${escapeXml(link)}</link>`)
    out.push(`    <guid isPermaLink="${item.guid ? 'false' : 'true'}">${escapeXml(item.guid ?? link)}</guid>`)
    if (date) out.push(`    <pubDate>${date.toUTCString()}</pubDate>`)
    if (item.description) out.push(`    <description>${cdata(item.description)}</description>`)
    if (item.content) out.push(`    <content:encoded>${cdata(item.content)}</content:encoded>`)
    if (item.author) out.push(`    <author>${escapeXml(item.author)}</author>`)
    for (const category of item.categories ?? []) out.push(`    <category>${escapeXml(category)}</category>`)
    out.push('  </item>')
  }
  out.push('</channel>', '</rss>', '')
  return out.join('\n')
}

export function renderAtom(meta: FeedMeta, items: readonly FeedItem[], selfUrl: string, base: string): string {
  const siteLink = absoluteUrl(meta.link, base)
  const out = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<feed xmlns="http://www.w3.org/2005/Atom"${meta.language ? ` xml:lang="${escapeXml(meta.language)}"` : ''}>`,
    `  <title>${escapeXml(meta.title)}</title>`,
    `  <id>${escapeXml(siteLink)}</id>`,
    `  <link href="${escapeXml(siteLink)}"/>`,
    `  <link href="${escapeXml(selfUrl)}" rel="self" type="application/atom+xml"/>`,
    `  <updated>${latest(items).toISOString()}</updated>`,
  ]
  if (meta.description) out.push(`  <subtitle>${escapeXml(meta.description)}</subtitle>`)
  if (meta.author) out.push(`  <author><name>${escapeXml(meta.author)}</name></author>`)
  for (const item of items) {
    const link = absoluteUrl(item.link, base)
    const updated = toDate(item.updated) ?? toDate(item.date) ?? new Date()
    const published = toDate(item.date)
    out.push('  <entry>')
    out.push(`    <title>${escapeXml(item.title)}</title>`)
    out.push(`    <link href="${escapeXml(link)}"/>`)
    out.push(`    <id>${escapeXml(item.guid ?? link)}</id>`)
    out.push(`    <updated>${updated.toISOString()}</updated>`)
    if (published) out.push(`    <published>${published.toISOString()}</published>`)
    if (item.author) out.push(`    <author><name>${escapeXml(item.author)}</name></author>`)
    if (item.description) out.push(`    <summary type="html">${escapeXml(item.description)}</summary>`)
    if (item.content) out.push(`    <content type="html">${escapeXml(item.content)}</content>`)
    for (const category of item.categories ?? []) out.push(`    <category term="${escapeXml(category)}"/>`)
    out.push('  </entry>')
  }
  out.push('</feed>', '')
  return out.join('\n')
}

/** `…/atom.xml`, `….atom` or `…/atom` paths are Atom; everything else is RSS. */
export function feedFormatForPath(path: string): FeedFormat {
  const clean = path.split('?')[0]!.toLowerCase()
  return /(?:\/atom(?:\.xml)?|\.atom)$/.test(clean) ? 'atom' : 'rss'
}
