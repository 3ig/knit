import type { EventHandler, EventHandlerRequest, H3Event } from 'h3'
import { feedFormatForPath, renderAtom, renderRss, type FeedFormat, type FeedItem, type FeedMeta } from '../lib/feeds'

export interface FeedDefinition extends FeedMeta {
  /** The items, newest first (Django `items()` + `item_*()`). */
  items: FeedItem[] | ((event: H3Event) => FeedItem[] | Promise<FeedItem[]>)
  /** Force a format; by default `…/atom.xml` / `….atom` paths serve Atom and anything else RSS 2.0. */
  format?: FeedFormat
  /** `Cache-Control: max-age` in seconds (default 300). */
  maxAge?: number
}

/**
 * Serves an RSS 2.0 or Atom feed from a route file (Django `Feed`):
 * ```ts
 * // server/routes/blog/feed.xml.ts (RSS) and server/routes/blog/atom.xml.ts (Atom)
 * export default defineFeed({ title: 'Blog', link: '/blog', items: async () => [...] })
 * ```
 */
export function defineFeed(feed: FeedDefinition): EventHandler<EventHandlerRequest, Promise<string>> {
  return defineEventHandler(async (event) => {
    const items = typeof feed.items === 'function' ? await feed.items(event) : feed.items
    const format = feed.format ?? feedFormatForPath(event.path)
    const base = getSiteUrl(event)
    const selfUrl = new URL(event.path.split('?')[0]!, `${base}/`).href
    setResponseHeaders(event, {
      'Content-Type': format === 'atom' ? 'application/atom+xml; charset=utf-8' : 'application/rss+xml; charset=utf-8',
      'Cache-Control': `public, max-age=${feed.maxAge ?? 300}`,
    })
    return format === 'atom' ? renderAtom(feed, items, selfUrl, base) : renderRss(feed, items, selfUrl, base)
  })
}
