# Cache, messages & humanize

Smaller batteries: the cache, flash messages and formatting helpers for numbers, dates and sizes.

## Cache

```ts
const stats = await cached('blog:stats', () => computeStats(), { ttl: 60 })   // seconds
const cache = useCache()      // get, set(key, value, { ttl }), has, delete, clear, getOrSet
```

The cache lives in Nitro's `useStorage('cache')`, so Nitro's `defineCachedEventHandler` uses the same backend. `NUXT_KNIT_CACHE_DRIVER` can be `memory` (the default), `fs` (`.data/cache`) or `redis` (`NUXT_KNIT_CACHE_URL`). When several callers in one process miss the same key at once, they share a single computation; with a shared driver (`fs`, `redis`) and several server processes, a cold key may be computed once per process. `pnpm manage clearcache` empties the fs or redis cache.

Expired entries don't linger: the `memory` driver drops them every minute and keeps at most `NUXT_KNIT_CACHE_MAX_ENTRIES` entries (10 000 by default; the least recently used goes first), the `fs` driver deletes expired `useCache()` entries every 10 minutes, and `redis` expires keys itself.

## Messages (flash)

```ts
// server
flash(event, { type: 'success', title: 'Post published', description: post.title })
```

The message is stored in a cookie and appears as a Nuxt UI toast on the next page load or client navigation. The cookie is then cleared. After a `$fetch` you can show the message immediately with `useFlash().check()`. `useFlash().show({ type, title })` shows a toast without a server round trip. The types are `success`, `info`, `warning` and `error`.

## Humanize

`shared/utils/humanize.ts` is auto-imported in components and on the server. It turns raw values into text people read:

| Function | Example |
| --- | --- |
| `naturaltime(date)` | "5 minutes ago", "1 day, 2 hours ago", "3 minutes from now" |
| `naturalday(date)` | "today", "yesterday", "tomorrow", "Nov 30, 2026" |
| `intcomma(1234567)` | "1,234,567" |
| `intword(1200000000)` | "1.2 billion" |
| `filesizeformat(4300000)` | "4.1 MB" |
| `` `vote${pluralize(n)}` `` / `pluralize(n, 'y,ies')` | "votes" / "ies" |
| `truncatewords(text, 3)` | "Knit is a …" |
| `ordinal(22)` | "22nd" |

## See also

- [Background tasks](tasks.md)
- [Configuration](configuration.md)
