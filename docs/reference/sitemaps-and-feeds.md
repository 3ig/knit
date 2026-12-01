# Sitemaps and feeds

Sitemap sources and RSS/Atom feeds. For concepts and examples, read the [guide](../sitemaps-and-feeds.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/sitemap`

### absoluteUrl

Resolves `loc` (an absolute URL or a path) against `base`.

```ts
function absoluteUrl(loc: string, base: string): string;
```

`import { absoluteUrl } from '@knit-framework/core/sitemap'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/sitemap/index.ts#L91)

### ChangeFrequency

How often a page is likely to change (the sitemap `<changefreq>` hint).

```ts
type ChangeFrequency = 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
```

`import { ChangeFrequency } from '@knit-framework/core/sitemap'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/sitemap/index.ts#L18)

### defineSitemap

Defines a sitemap section. Export it from a layer's `server/sitemaps/*.ts`; `/sitemap.xml`
merges every section. Relative `loc`s resolve against the site URL.

```ts
function defineSitemap(urls: SitemapSource): KnitSitemap;
```

`import { defineSitemap } from '@knit-framework/core/sitemap'`

**Example**

```ts
// layers/blog/server/sitemaps/blog.ts
export default defineSitemap(async () => [
  { loc: '/blog', changefreq: 'daily' },
  ...(await useDB().query.post.findMany()).map(p => ({ loc: `/blog/${p.slug}`, lastmod: p.updatedAt })),
])
```

**Example**

```ts
// layers/blog/server/sitemaps/blog.ts
export default defineSitemap(async () => [
  { loc: '/blog', changefreq: 'daily' },
  ...(await useDB().query.post.findMany()).map(p => ({ loc: `/blog/${p.slug}`, lastmod: p.updatedAt })),
])
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/sitemap/index.ts#L56)

### escapeXml

Escapes `& < > " '` for use in XML text and attribute values.

```ts
function escapeXml(value: string): string;
```

`import { escapeXml } from '@knit-framework/core/sitemap'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/sitemap/index.ts#L81)

### KnitSitemap

A sitemap section made by `defineSitemap()`.

```ts
interface KnitSitemap {
    readonly kind: 'knit-sitemap';
    readonly urls: SitemapSource;
}
```

`import { KnitSitemap } from '@knit-framework/core/sitemap'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `kind` | `'knit-sitemap'` |  | Always `'knit-sitemap'`; how Knit recognises sitemap exports. |
| `urls` | `SitemapSource` |  | The function that returns the section's entries. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/sitemap/index.ts#L39)

### renderSitemap

Renders entries as a sitemap XML document: relative URLs resolved against `base`, duplicates
dropped, at most `SITEMAP_MAX_URLS` entries.

```ts
function renderSitemap(entries: readonly SitemapEntry[], base: string): string;
```

`import { renderSitemap } from '@knit-framework/core/sitemap'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/sitemap/index.ts#L107)

### SITEMAP_MAX_URLS

Sitemaps are capped at 50,000 URLs by the protocol.

```ts
const SITEMAP_MAX_URLS: 50000
```

`import { SITEMAP_MAX_URLS } from '@knit-framework/core/sitemap'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/sitemap/index.ts#L101)

### SitemapEntry

A sitemap entry: a URL or path, or a `SitemapUrl` with hints.

```ts
type SitemapEntry = string | SitemapUrl;
```

`import { SitemapEntry } from '@knit-framework/core/sitemap'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/sitemap/index.ts#L33)

### SitemapEvent

The request a sitemap source is called with. Inside Nitro it is the full h3 event; it is
declared structurally here so this module needs no h3 import.

```ts
interface SitemapEvent {
    path: string;
    headers: Headers;
}
```

`import { SitemapEvent } from '@knit-framework/core/sitemap'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `path` | `string` |  | Request path, including the query string. |
| `headers` | `Headers` |  | Request headers. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/sitemap/index.ts#L10)

### SitemapSource

What `defineSitemap()` takes: a function of the request that returns the entries.

```ts
type SitemapSource = (event: SitemapEvent) => SitemapEntry[] | Promise<SitemapEntry[]>;
```

`import { SitemapSource } from '@knit-framework/core/sitemap'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/sitemap/index.ts#L36)

### SitemapUrl

One sitemap entry with its optional hints.

```ts
interface SitemapUrl {
    loc: string;
    lastmod?: Date | string | null;
    changefreq?: ChangeFrequency;
    priority?: number;
}
```

`import { SitemapUrl } from '@knit-framework/core/sitemap'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `loc` | `string` |  | Absolute URL or a path (resolved against the site URL). |
| `lastmod?` | `Date | string | null` |  | Last modification time (`<lastmod>`); invalid dates are left out. |
| `changefreq?` | `ChangeFrequency` |  | How often the page changes (`<changefreq>`). |
| `priority?` | `number` |  | Relative priority from 0.0 to 1.0 (`<priority>`); clamped to that range. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/sitemap/index.ts#L21)

## `@knit-framework/core/feeds`

### FeedFormat

The feed formats: RSS 2.0 (`rss`) or Atom 1.0 (`atom`).

```ts
type FeedFormat = 'rss' | 'atom';
```

`import { FeedFormat } from '@knit-framework/core/feeds'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/feeds/index.ts#L44)

### feedFormatForPath

`…/atom.xml`, `….atom` or `…/atom` paths are Atom; everything else is RSS.

```ts
function feedFormatForPath(path: string): FeedFormat;
```

`import { feedFormatForPath } from '@knit-framework/core/feeds'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/feeds/index.ts#L143)

### FeedItem

One entry of a feed.

```ts
interface FeedItem {
    title: string;
    link: string;
    description?: string;
    content?: string;
    date?: Date | string | null;
    updated?: Date | string | null;
    guid?: string;
    author?: string;
    categories?: string[];
}
```

`import { FeedItem } from '@knit-framework/core/feeds'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string` |  | Entry title. |
| `link` | `string` |  | Absolute URL or path. |
| `description?` | `string` |  | Summary (plain text or HTML). |
| `content?` | `string` |  | Full content (HTML), Atom `<content>`. |
| `date?` | `Date | string | null` |  | Publication date. |
| `updated?` | `Date | string | null` |  | Last update (Atom `<updated>`); defaults to `date`. |
| `guid?` | `string` |  | Stable id; defaults to the absolute link. |
| `author?` | `string` |  | Author name. |
| `categories?` | `string[]` |  | Category labels. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/feeds/index.ts#L8)

### FeedMeta

The feed's own title, link and details.

```ts
interface FeedMeta {
    title: string;
    link: string;
    description?: string;
    language?: string;
    author?: string;
}
```

`import { FeedMeta } from '@knit-framework/core/feeds'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string` |  | Feed title. |
| `link` | `string` |  | Site/section URL (absolute or path). |
| `description?` | `string` |  | Feed description. RSS falls back to `title`. |
| `language?` | `string` |  | Language code, e.g. `en` or `de-AT`. |
| `author?` | `string` |  | Feed author name (Atom only). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/feeds/index.ts#L30)

### renderAtom

Renders an Atom 1.0 document. Takes the same arguments as `renderRss()`.

```ts
function renderAtom(meta: FeedMeta, items: readonly FeedItem[], selfUrl: string, base: string): string;
```

`import { renderAtom } from '@knit-framework/core/feeds'`

| Parameter | Type | Description |
| --- | --- | --- |
| `meta` | `FeedMeta` |  |
| `items` | `readonly FeedItem[]` |  |
| `selfUrl` | `string` | The feed's own absolute URL (`link rel="self"`). |
| `base` | `string` | Base URL that relative links resolve against. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/feeds/index.ts#L109)

### renderRss

Renders an RSS 2.0 document. `defineFeed()` calls it; use it directly to serve a feed your own way.

```ts
function renderRss(meta: FeedMeta, items: readonly FeedItem[], selfUrl: string, base: string): string;
```

`import { renderRss } from '@knit-framework/core/feeds'`

| Parameter | Type | Description |
| --- | --- | --- |
| `meta` | `FeedMeta` |  |
| `items` | `readonly FeedItem[]` |  |
| `selfUrl` | `string` | The feed's own absolute URL (`atom:link rel="self"`). |
| `base` | `string` | Base URL that relative links resolve against. |

**Example**

```ts
const items = posts.map(p => ({ title: p.title, link: `/blog/${p.slug}`, date: p.publishedAt }))
const xml = renderRss(
  { title: 'Blog', link: '/blog', language: 'en' },
  items,
  'https://example.com/blog/feed.xml',
  'https://example.com',
)
```

**Example**

```ts
const items = posts.map(p => ({ title: p.title, link: `/blog/${p.slug}`, date: p.publishedAt }))
const xml = renderRss(
  { title: 'Blog', link: '/blog', language: 'en' },
  items,
  'https://example.com/blog/feed.xml',
  'https://example.com',
)
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/feeds/index.ts#L74)

## See also

- [API reference](index.md)
