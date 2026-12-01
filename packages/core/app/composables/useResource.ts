/**
 * Typed client for a public resource (`defineResource`), the counterpart of DRF's generated
 * API client. Pass the table type for typed rows:
 *
 *   const comments = useResource<typeof comment, { author: { id: string, name: string } }>('comments')
 *   const { items, total, page, refresh } = comments.list({ filters: () => ({ postId: post.value?.id }) })
 *   await comments.create({ postId: 3, body: 'Nice post!' })
 *
 * `list()` uses `useFetch` (SSR + reactive query), so call it in `setup`. `get`/`create`/
 * `update`/`remove` are plain `$fetch` calls; errors keep the server's 422 `data.issues` shape
 * (see `resourceParseError`).
 */
import type { Ref } from 'vue'
import {
  DEFAULT_RESOURCE_PREFIX,
  resourceUrl,
  type ResourceChoice,
  type ResourcePage,
  type ResourceSchema,
} from '#framework/resources-types'

/** Anything with Drizzle's inferred row types (a `pgTable(...)`). */
export interface ResourceTableLike {
  $inferSelect: object
  $inferInsert: object
}

/** JSON over the wire: dates arrive as ISO strings. */
export type ResourceJson<V> = V extends Date
  ? string
  : V extends readonly (infer I)[]
    ? ResourceJson<I>[]
    : V extends object
      ? { [K in keyof V]: ResourceJson<V[K]> }
      : V

/** A row as the resource returns it. `Extra` adds fields that `serialize()` puts on top. */
export type ResourceRow<T extends ResourceTableLike, Extra extends object = Record<never, never>> = ResourceJson<T['$inferSelect']> & Extra

/** Request body for create/update (dates may be ISO strings). */
export type ResourceInput<T extends ResourceTableLike> = {
  [K in keyof T['$inferInsert']]?: T['$inferInsert'][K] extends Date | null | undefined
    ? T['$inferInsert'][K] | string
    : T['$inferInsert'][K]
}

export type ResourceFilterValue = string | number | boolean | null | undefined

export interface ResourceListOptions {
  /** `?field=value` filters (only the resource's `filterFields` are honoured). `undefined` values are dropped. */
  filters?: MaybeRefOrGetter<Record<string, ResourceFilterValue>>
  /** Initial page (1-based). */
  page?: number
  perPage?: number
  /** Initial search text (`?q=`). */
  q?: string
  /** Initial sort, e.g. `-createdAt`. */
  sort?: string
  /** `useFetch` key; defaults to one derived from the slug. */
  key?: string
  /** Don't fetch during SSR. */
  lazy?: boolean
  server?: boolean
}

type Id = string | number

export function useResource<T extends ResourceTableLike, Extra extends object = Record<never, never>>(slug: string) {
  type Row = ResourceRow<T, Extra>
  const config = useRuntimeConfig()
  const prefix = (config.public as { knitResources?: { prefix?: string } }).knitResources?.prefix || DEFAULT_RESOURCE_PREFIX
  const base = resourceUrl(prefix, slug)
  // Forward the visitor's cookies during SSR so scoped/permissioned reads match the browser.
  const headers = import.meta.server ? useRequestHeaders(['cookie']) : undefined
  const call = <R>(url: string, options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE', body?: object, query?: Record<string, unknown> } = {}): Promise<R> =>
    $fetch<R>(url, { ...options, ...(headers ? { headers } : {}) })

  /** Paginated, filterable, searchable list (reactive: changing `page`, `q`, `sort` or filters refetches). */
  function list(options: ResourceListOptions = {}) {
    const page = ref(options.page ?? 1)
    const perPage = ref<number | undefined>(options.perPage)
    const q = ref(options.q ?? '')
    const sort = ref(options.sort ?? '')
    const query = computed(() => {
      const filters = Object.fromEntries(
        Object.entries(toValue(options.filters) ?? {}).filter(([, v]) => v !== undefined),
      )
      return {
        ...filters,
        page: page.value,
        perPage: perPage.value,
        q: q.value || undefined,
        sort: sort.value || undefined,
      }
    })
    // Back to page 1 when the result set changes shape.
    watch([q, sort, () => JSON.stringify(toValue(options.filters) ?? {})], () => {
      page.value = 1
    })
    const fetched = useFetch<ResourcePage<Row>>(base, {
      key: options.key ?? `knit:resource:${slug}`,
      query,
      ...(headers ? { headers } : {}),
      ...(options.lazy !== undefined ? { lazy: options.lazy } : {}),
      ...(options.server !== undefined ? { server: options.server } : {}),
      watch: [query],
    })
    const items = computed<Row[]>(() => fetched.data.value?.items ?? [])
    const total = computed(() => fetched.data.value?.total ?? 0)
    const pages = computed(() => fetched.data.value?.pages ?? 1)
    return {
      ...fetched,
      items,
      total,
      pages,
      page: page as Ref<number>,
      perPage,
      q,
      sort,
    }
  }

  return {
    slug,
    url: base,
    list,
    /** One row (404 outside the resource's scope). */
    get: (id: Id): Promise<Row> => call<Row>(resourceUrl(prefix, slug, id)),
    /** One page without reactivity (scripts, event handlers). */
    fetchPage: (query: Record<string, ResourceFilterValue> = {}): Promise<ResourcePage<Row>> =>
      call<ResourcePage<Row>>(base, { query }),
    create: (data: ResourceInput<T>): Promise<Row> => call<Row>(base, { method: 'POST', body: data }),
    update: (id: Id, data: ResourceInput<T>): Promise<Row> => call<Row>(resourceUrl(prefix, slug, id), { method: 'PATCH', body: data }),
    remove: (id: Id): Promise<void> => call<void>(resourceUrl(prefix, slug, id), { method: 'DELETE' }),
    /** Form metadata (`_schema`) for the current user. */
    schema: (): Promise<ResourceSchema> => call<ResourceSchema>(resourceUrl(prefix, slug, '_schema')),
    /** Foreign-key options for one of this resource's fields. */
    choices: (field: string, query: { q?: string, ids?: string, limit?: number } = {}): Promise<ResourceChoice[]> =>
      call<ResourceChoice[]>(resourceUrl(prefix, slug, '_choices', field), { query }),
  }
}
