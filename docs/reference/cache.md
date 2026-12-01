# Cache

The cache behind `cached()` and `useCache()`. For concepts and examples, read the [guide](../utilities.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/cache`

### CACHE_PREFIX

Key prefix for entries written by `useCache()` / `cached()`.

```ts
const CACHE_PREFIX: "knit"
```

`import { CACHE_PREFIX } from '@knit-framework/core/cache'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/cache/index.ts#L57)

### CacheDriverName

The cache drivers: `memory` (one process), `fs` or `redis` (shared).

```ts
type CacheDriverName = 'memory' | 'fs' | 'redis';
```

`import { CacheDriverName } from '@knit-framework/core/cache'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/cache/index.ts#L12)

### CacheSetOptions

Options for `set()`, `getOrSet()` and `cached()`.

```ts
interface CacheSetOptions {
    ttl?: number;
}
```

`import { CacheSetOptions } from '@knit-framework/core/cache'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `ttl?` | `number` |  | Seconds until the entry expires; `0` means never. Default: the configured TTL. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/cache/index.ts#L71)

### CacheSettings

Cache settings (`NUXT_KNIT_CACHE_*`).

```ts
interface CacheSettings {
    driver: CacheDriverName;
    base: string;
    url: string;
    ttl: number;
}
```

`import { CacheSettings } from '@knit-framework/core/cache'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `driver` | `CacheDriverName` | `'memory'` | Where values are stored. |
| `base` | `string` |  | fs directory. |
| `url` | `string` |  | redis URL. |
| `ttl` | `number` | `300` | Default TTL in seconds; `0` keeps values until they are deleted. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/cache/index.ts#L15)

### createCache

A cache API over an unstorage instance. Concurrent misses for a key share one computation.
Inside the server, use `useCache()` or `cached()`, which wrap the project's cache.

```ts
function createCache(storage: Storage, defaultTtl: number): KnitCache;
```

`import { createCache } from '@knit-framework/core/cache'`

| Parameter | Type | Description |
| --- | --- | --- |
| `storage` | `Storage<StorageValue>` |  |
| `defaultTtl` | `number` | Seconds an entry lives when `set` gets no `ttl`; `0` means forever. |

**Example**

```ts
import { createStorage } from 'unstorage'

const cache = createCache(createStorage(), 60)
const stats = await cache.getOrSet('blog:stats', () => computeStats(), { ttl: 300 })
await cache.delete('blog:stats')
```

**Example**

```ts
import { createStorage } from 'unstorage'

const cache = createCache(createStorage(), 60)
const stats = await cache.getOrSet('blog:stats', () => computeStats(), { ttl: 300 })
await cache.delete('blog:stats')
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/cache/index.ts#L103)

### createCacheDriver

Creates the unstorage driver for the configured backend.

```ts
async function createCacheDriver(settings: Pick<CacheSettings, 'driver' | 'base' | 'url'>): Promise<Driver>;
```

`import { createCacheDriver } from '@knit-framework/core/cache'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/cache/index.ts#L41)

### KnitCache

The cache API `useCache()` returns. Values are stored as JSON.

```ts
interface KnitCache {
    get: <T = unknown>(key: string) => Promise<T | undefined>;
    set: <T>(key: string, value: T, options?: CacheSetOptions) => Promise<void>;
    has: (key: string) => Promise<boolean>;
    delete: (key: string) => Promise<void>;
    clear: () => Promise<void>;
    getOrSet: <T>(key: string, compute: () => T | Promise<T>, options?: CacheSetOptions) => Promise<T>;
}
```

`import { KnitCache } from '@knit-framework/core/cache'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `get` | `<T = unknown>(key: string) => Promise<T | undefined>` |  | The value under `key`, or `undefined` when missing or expired. |
| `set` | `<T>(key: string, value: T, options?: CacheSetOptions) => Promise<void>` |  | Stores `value` under `key` for `options.ttl` seconds. |
| `has` | `(key: string) => Promise<boolean>` |  | True when `key` holds a value that has not expired. |
| `delete` | `(key: string) => Promise<void>` |  | Removes `key`. |
| `clear` | `() => Promise<void>` |  | Removes every `useCache()` entry (Nitro's own cache entries are left alone). |
| `getOrSet` | `<T>(key: string, compute: () => T | Promise<T>, options?: CacheSetOptions) => Promise<T>` |  | Returns the cached value, or computes, stores and returns it. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/cache/index.ts#L77)

### openCacheStorage

Opens a standalone storage for the configured cache (used by `manage clearcache`).

```ts
async function openCacheStorage(settings: Pick<CacheSettings, 'driver' | 'base' | 'url'>): Promise<Storage>;
```

`import { openCacheStorage } from '@knit-framework/core/cache'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/cache/index.ts#L164)

## See also

- [API reference](index.md)
