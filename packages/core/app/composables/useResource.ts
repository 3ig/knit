/**
 * Typed client for a public resource (`defineResource`). The slug types everything
 * (`Knit.Resources`): rows are what the resource serializes, bodies are the table's insert type
 * and `filters` keys are the resource's `filterFields`.
 *
 *   const comments = useResource('comments')
 *   const { items, total, page, refresh } = comments.list({ filters: () => ({ postId: post.value?.id }) })
 *   await comments.create({ postId: 3, body: 'Nice post!' })
 *
 * A slug that is not a string literal (or the explicit form
 * `useResource<typeof comment, { author: … }>('comments')`) still works.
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
  type ResourceCursorPage,
  type ResourcePage,
  type ResourceSchema,
} from '#knit/resources-types'
import type {
  KnitDynamicString,
  KnitResourceFilterField,
  KnitResourceFilterKey,
  KnitResourceInput,
  KnitResourceRow,
  KnitResourceSlug,
  ResourceInput,
  ResourceRow,
  ResourceTableLike,
} from '../../shared/knit-types'

export type { ResourceInput, ResourceJson, ResourceRow, ResourceTableLike } from '../../shared/knit-types'

export type ResourceFilterValue = string | number | boolean | null | undefined

export interface ResourceListOptions<FilterKey extends string = string> {
  /** `?field=value` filters (only the resource's `filterFields` are honoured). `undefined` values are dropped. */
  filters?: MaybeRefOrGetter<Partial<Record<FilterKey, ResourceFilterValue>>>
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

/** Options for `useResource().infinite()`. */
export interface ResourceInfiniteOptions<FilterKey extends string = string> {
  /** `?field=value` filters (only the resource's `filterFields` are honoured). `undefined` values are dropped. */
  filters?: MaybeRefOrGetter<Partial<Record<FilterKey, ResourceFilterValue>>>
  /** Rows per load. Default: the resource's `perPage`. */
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

function createResourceClient<Row, Input extends object, FilterKey extends string>(slug: string) {
  const prefix = (useAppConfig() as { knitResources?: { prefix?: string } }).knitResources?.prefix || DEFAULT_RESOURCE_PREFIX
  const base = resourceUrl(prefix, slug)
  // Forward the visitor's cookies during SSR so scoped/permissioned reads match the browser.
  const headers = import.meta.server ? useRequestHeaders(['cookie']) : undefined
  const call = <R>(url: string, options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE', body?: object, query?: Record<string, unknown> } = {}): Promise<R> =>
    $fetch<R>(url, { ...options, ...(headers ? { headers } : {}) })

  /** Paginated, filterable, searchable list (reactive: changing `page`, `q`, `sort` or filters refetches). */
  function list(options: ResourceListOptions<FilterKey> = {}) {
    const page = ref(options.page ?? 1)
    const perPage = ref<number | undefined>(options.perPage)
    const q = ref(options.q ?? '')
    const sort = ref(options.sort ?? '')
    const query = computed(() => {
      const filters: Record<string, ResourceFilterValue> = Object.fromEntries(
        Object.entries<ResourceFilterValue>(toValue(options.filters) ?? {}).filter(([, v]) => v !== undefined),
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

  /**
   * A list that grows: the first rows now (rendered on the server), more with `loadMore()` until
   * `hasMore` is false. For "load more" buttons and infinite scroll. It pages by cursor, so the
   * server counts nothing and there is no total. Changing `q`, `sort` or the filters starts over.
   * @experimental
   */
  function infinite(options: ResourceInfiniteOptions<FilterKey> = {}) {
    const perPage = ref<number | undefined>(options.perPage)
    const q = ref(options.q ?? '')
    const sort = ref(options.sort ?? '')
    const query = computed(() => {
      const filters: Record<string, ResourceFilterValue> = Object.fromEntries(
        Object.entries<ResourceFilterValue>(toValue(options.filters) ?? {}).filter(([, v]) => v !== undefined),
      )
      return { ...filters, perPage: perPage.value, q: q.value || undefined, sort: sort.value || undefined }
    })
    const firstQuery = computed(() => ({ ...query.value, cursor: '' }))
    const first = useFetch<ResourceCursorPage<Row>>(base, {
      key: options.key ?? `knit:resource:${slug}:infinite`,
      query: firstQuery,
      ...(headers ? { headers } : {}),
      ...(options.lazy !== undefined ? { lazy: options.lazy } : {}),
      ...(options.server !== undefined ? { server: options.server } : {}),
      watch: [firstQuery],
    })
    const more = ref([]) as Ref<Row[]>
    const next = ref<string | null>(null)
    const loadingMore = ref(false)
    // A new first page (first load, a refresh, another search): what was loaded after the old one goes.
    watch(() => first.data.value, (page) => {
      more.value = []
      next.value = page?.next ?? null
    }, { immediate: true })

    /** Loads the next rows and appends them. Does nothing while a load is running or at the end. */
    async function loadMore(): Promise<void> {
      if (next.value === null || loadingMore.value) return
      loadingMore.value = true
      const startedFrom = first.data.value
      try {
        const page = await call<ResourceCursorPage<Row>>(base, { query: { ...query.value, cursor: next.value } })
        // The list started over while this was loading: these rows belong to the old one.
        if (first.data.value !== startedFrom) return
        more.value = [...more.value, ...page.items]
        next.value = page.next
      }
      finally {
        loadingMore.value = false
      }
    }

    return {
      ...first,
      /** Every row loaded so far. */
      items: computed<Row[]>(() => [...((first.data.value?.items ?? []) as Row[]), ...more.value]),
      /** Whether `loadMore()` has more rows to fetch. */
      hasMore: computed(() => next.value !== null),
      loadMore,
      /** True while `loadMore()` is fetching. */
      loadingMore: loadingMore as Ref<boolean>,
      perPage,
      q,
      sort,
    }
  }

  return {
    slug,
    url: base,
    list,
    infinite,
    /** One row (404 outside the resource's scope). */
    get: (id: Id): Promise<Row> => call<Row>(resourceUrl(prefix, slug, id)),
    /** One page without reactivity (scripts, event handlers). */
    fetchPage: (query: Partial<Record<FilterKey | 'page' | 'perPage' | 'q' | 'sort', ResourceFilterValue>> = {}): Promise<ResourcePage<Row>> =>
      call<ResourcePage<Row>>(base, { query }),
    /**
     * One page by cursor, without reactivity: pass the page's `next` as `cursor` for the one after (omit it for the first).
     * @experimental
     */
    fetchCursorPage: (query: Partial<Record<FilterKey | 'perPage' | 'q' | 'sort' | 'cursor', ResourceFilterValue>> = {}): Promise<ResourceCursorPage<Row>> =>
      call<ResourceCursorPage<Row>>(base, { query: { ...query, cursor: query.cursor ?? '' } }),
    create: (data: Input): Promise<Row> => call<Row>(base, { method: 'POST', body: data }),
    update: (id: Id, data: Input): Promise<Row> => call<Row>(resourceUrl(prefix, slug, id), { method: 'PATCH', body: data }),
    remove: (id: Id): Promise<void> => call<void>(resourceUrl(prefix, slug, id), { method: 'DELETE' }),
    /** Form metadata (`_schema`) for the current user. */
    schema: (): Promise<ResourceSchema> => call<ResourceSchema>(resourceUrl(prefix, slug, '_schema')),
    /** Foreign-key options for one of this resource's fields. */
    choices: (field: string, query: { q?: string, ids?: string, limit?: number } = {}): Promise<ResourceChoice[]> =>
      call<ResourceChoice[]>(resourceUrl(prefix, slug, '_choices', field), { query }),
  }
}

/** What `useResource()` returns, for rows of type `Row`, bodies of type `Input` and the given filter keys. */
export type ResourceClient<Row, Input extends object = Record<string, unknown>, FilterKey extends string = string>
  = ReturnType<typeof createResourceClient<Row, Input, FilterKey>>

/**
 * Typed client for a public resource. By slug, everything is typed from the resource's
 * `defineResource()` (`Knit.Resources`): rows are what it serializes (as JSON, so dates are
 * strings), `create`/`update` take the table's insert type and `filters` keys are its
 * `filterFields`. An unknown literal slug is a compile error.
 *
 * `list()` wraps `useFetch` (SSR, reactive `page`/`q`/`sort`/filters), so call it in `setup`.
 * `get`, `fetchPage`, `create`, `update`, `remove`, `schema` and `choices` are plain `$fetch`
 * calls; read their errors with `resourceParseError`.
 * @param slug The resource's slug.
 * @signature function useResource(slug: KnitResourceSlug): ResourceClient<Knit.Resources[slug]['row'], Knit.Resources[slug]['input']>
 * @example
 * ```ts
 * const comments = useResource('comments')
 * const { items, total, page, q, pending, refresh } = comments.list({
 *   filters: () => ({ postId: post.value?.id }),
 *   perPage: 20,
 * })
 * await comments.create({ postId: 3, body: 'Nice!' })
 * await comments.update(3, { body: 'Nicer!' })
 * ```
 */
export function useResource<const Slug extends KnitResourceSlug>(
  slug: Slug,
): ResourceClient<KnitResourceRow<Slug>, KnitResourceInput<Slug>, KnitResourceFilterKey<KnitResourceFilterField<Slug>>>
/** With an explicit table type (and the fields `serialize()` adds). */
export function useResource<T extends ResourceTableLike = never, Extra extends object = Record<never, never>>(
  slug: [T] extends [never] ? never : string,
): ResourceClient<ResourceRow<T, Extra>, ResourceInput<T>>
/** A slug computed at runtime (a non-literal `string`): rows are plain records. */
export function useResource<S extends string>(slug: KnitDynamicString<S>): ResourceClient<Record<string, unknown>>
// One implementation for every overload: the type parameters only exist at compile time.
export function useResource(slug: string): unknown {
  return createResourceClient<unknown, object, string>(slug)
}
