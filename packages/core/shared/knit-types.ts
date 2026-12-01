/**
 * Project-wide types, derived at the type level from what the kernel generates.
 *
 * Inside a Nuxt project the generated `types/knit-project.d.ts` augments `KnitProjectTypes` with
 * the project's app labels, merged schema and the task / channel / resource barrels; everything
 * below is computed from that and mirrored in the global `Knit` namespace (`Knit.Permission`,
 * `Knit.Tasks`, `Knit.Channels`, `Knit.Resources`, …).
 *
 * Outside a project (the `manage` CLI, plain `tsc` over tests) the interface stays empty and every
 * type falls back to a permissive `string`-based one, so the same signatures compile everywhere.
 *
 * Types only, with no imports: safe to `import type` from the client, the server and the CLI.
 */

/**
 * @internal
 * Filled in by the generated `knit-project.d.ts`:
 * `appLabel` (union of labels), `schema` (the merged Drizzle schema) and `taskModules` /
 * `channelModules` / `resourceModules` (the types of the generated barrels).
 */
export interface KnitProjectTypes {}

type ProjectType<K extends string, Fallback> = KnitProjectTypes extends Record<K, infer V> ? V : Fallback

/** `string` when a union is empty, so call sites never see `never`. */
type OrString<T> = [T] extends [never] ? string : T

/** Every export of every module of a generated barrel (`{ "<layer>/<file>": namespace }`). */
type BarrelExports<Modules> = Modules[keyof Modules] extends infer Module
  ? Module extends unknown ? Module[keyof Module] : never
  : never

// ---------------------------------------------------------------------------------------------
// App labels and permissions
// ---------------------------------------------------------------------------------------------

/** The four actions every model gets a permission for (same as `MODEL_ACTIONS`). */
export type KnitModelAction = 'view' | 'add' | 'change' | 'delete'

/**
 * Union of the project's app labels (`'auth' | 'blog' | …`); `string` outside a project.
 * @signature type KnitAppLabel = 'auth' | 'blog' | … // string outside a project
 */
export type KnitAppLabel = OrString<ProjectType<'appLabel', string>>

/**
 * Database table names of a Drizzle schema object (relations and enums are skipped).
 * @signature type KnitTableNames<Schema> = string // union of the table names in Schema
 */
export type KnitTableNames<Schema> = {
  [K in keyof Schema]: Schema[K] extends { _: { brand: 'Table', name: infer Name extends string } } ? Name : never
}[keyof Schema]

/** The labels `Table` starts with (`<label>_<model>`, with a non-empty model). */
type MatchingLabels<Table extends string, Label extends string> = Label extends unknown
  ? Table extends `${Label}_${infer Model}` ? (Model extends '' ? never : Label) : never
  : never

/** Of labels that all prefix one table name, the longest: the one no other label extends. */
type LongestLabel<Candidate extends string, All extends string = Candidate> = Candidate extends unknown
  ? [Extract<All, `${Candidate}_${string}`>] extends [never] ? Candidate : never
  : never

/** Without a registered label: the part before the first `_`, else the `general` app. */
type FallbackIdentity<Table extends string> = Table extends `${infer App}_${infer Model}`
  ? { app: App, model: Model }
  : { app: 'general', model: Table }

/**
 * `'blog_post'` → `{ app: 'blog', model: 'post' }`: the type-level twin of `modelIdentity()`.
 * The app is the longest label the table name starts with.
 * @signature type KnitModelIdentity<Table extends string, Label extends string = KnitAppLabel> = { app: Label, model: string }
 */
export type KnitModelIdentity<Table extends string, Label extends string = KnitAppLabel> = Table extends unknown
  ? string extends Label
    ? FallbackIdentity<Table>
    : [MatchingLabels<Table, Label>] extends [never]
        ? FallbackIdentity<Table>
        : LongestLabel<MatchingLabels<Table, Label>> extends infer App extends string
          ? Table extends `${App}_${infer Model}` ? { app: App, model: Model } : never
          : never
  : never

/**
 * `'blog_post'` → `'blog.view_post' | 'blog.add_post' | 'blog.change_post' | 'blog.delete_post'`.
 * @signature type KnitModelPermissions<Table extends string, Label extends string = KnitAppLabel> = `${app}.${KnitModelAction}_${model}`
 */
export type KnitModelPermissions<Table extends string, Label extends string = KnitAppLabel>
  = KnitModelIdentity<Table, Label> extends infer Identity
    ? Identity extends { app: infer App extends string, model: infer Model extends string }
      ? `${App}.${KnitModelAction}_${Model}`
      : never
    : never

/**
 * Every model permission of the project (`<label>.<view|add|change|delete>_<model>`), from the
 * table names of the merged schema. `string` outside a project.
 * @signature type KnitPermission = 'blog.view_post' | 'blog.add_post' | … // string outside a project
 */
export type KnitPermission = OrString<
  string extends KnitTableNames<ProjectType<'schema', unknown>>
    ? never
    : KnitModelPermissions<KnitTableNames<ProjectType<'schema', unknown>>>
>

/**
 * What permission parameters accept: the known model permissions (for autocompletion) and any
 * other string, because custom permissions (`registerAdminModel(…, { customPermissions })`) are
 * only known at runtime.
 */
export type KnitPermissionInput = KnitPermission | (string & {})

/**
 * A permission inside a resource / channel rule: the known ones, or any `<app>.<codename>`.
 * (Rule strings without a dot are the levels `'public' | 'authenticated' | 'staff' | 'superuser'`.)
 */
export type KnitPermissionRule = KnitPermission | (`${string}.${string}` & {})

// ---------------------------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------------------------

/**
 * A value after `JSON.parse(JSON.stringify(value))`: what crosses the task queue.
 * Dates become strings and `undefined` becomes `null`, recursively.
 * @signature type KnitJson<V> = V // with Date → string and undefined → null, recursively
 */
export type KnitJson<V> = V extends Date
  ? string
  : V extends undefined | void
    ? null
    : V extends readonly (infer Item)[]
      ? KnitJson<Item>[]
      : V extends object
        ? { [K in keyof V]: KnitJson<V[K]> }
        : V

type TaskName<Export> = Export extends { readonly kind: 'knit-task', readonly definition: { name: infer Name extends string } } ? Name : never

type TaskTypes<Export> = Export extends {
  readonly kind: 'knit-task'
  readonly definition: { run: (payload: infer Payload, ...rest: never[]) => infer Result }
}
  ? { payload: Payload, result: Awaited<Result> }
  : never

/**
 * `{ '<task name>': { payload, result } }` for every `defineTask()` exported from a tasks barrel.
 * @signature type KnitTasksOf<Modules> = { [taskName: string]: { payload: unknown, result: unknown } }
 */
export type KnitTasksOf<Modules> = {
  [Export in BarrelExports<Modules> as TaskName<Export>]: TaskTypes<Export>
}

/**
 * The project's tasks by name: `KnitTasks['blog.stats']['payload' | 'result']`.
 * @signature type KnitTasks = { [taskName: string]: { payload: unknown, result: unknown } }
 */
export type KnitTasks = KnitTasksOf<ProjectType<'taskModules', Record<never, never>>>

/** A registered task name; `string` when the project has no tasks (or outside a project). */
export type KnitTaskName = OrString<keyof KnitTasks & string>

/**
 * Payload of a task by name (`unknown` for names that are not known at compile time).
 * @signature type KnitTaskPayload<Name extends string> = KnitTasks[Name]['payload'] // or unknown
 */
export type KnitTaskPayload<Name extends string> = Name extends keyof KnitTasks
  ? KnitTasks[Name] extends { payload: infer Payload } ? Payload : unknown
  : unknown

/**
 * Return value of a task by name (`unknown` for names that are not known at compile time).
 * @signature type KnitTaskResult<Name extends string> = KnitTasks[Name]['result'] // or unknown
 */
export type KnitTaskResult<Name extends string> = Name extends keyof KnitTasks
  ? KnitTasks[Name] extends { result: infer Result } ? Result : unknown
  : unknown

/**
 * Accepts a non-literal `string` only: lets a name computed at runtime through, while a string
 * literal has to be one of the known names (see the overloads of `enqueue`, `useResource`).
 */
export type KnitDynamicString<S extends string> = string extends S ? S : never

// ---------------------------------------------------------------------------------------------
// Realtime channels
// ---------------------------------------------------------------------------------------------

type ChannelParamName<Segment extends string> = Segment extends `{${infer Name}}` ? Name : never

type ChannelParamNames<Pattern extends string> = Pattern extends `${infer Head}:${infer Tail}`
  ? ChannelParamName<Head> | ChannelParamNames<Tail>
  : ChannelParamName<Pattern>

/**
 * `'comments:post:{id}'` → `{ id: string }`; `*` segments add nothing.
 * @signature type KnitChannelParams<Pattern extends string> = Record<param, string> // one key per {param} in Pattern
 */
export type KnitChannelParams<Pattern extends string> = string extends Pattern
  ? Record<string, string>
  : { [Name in ChannelParamNames<Pattern>]: string }

type ChannelSegment<Segment extends string> = Segment extends '*' | `{${string}}` ? string : Segment

/**
 * `'comments:post:{id}'` → `` `comments:post:${string}` ``: the names a pattern stands for.
 * @signature type KnitChannelNameOf<Pattern extends string> = string // Pattern with each {param} and * segment replaced by ${string}
 */
export type KnitChannelNameOf<Pattern extends string> = string extends Pattern
  ? string
  : Pattern extends `${infer Head}:${infer Tail}`
    ? `${ChannelSegment<Head>}:${KnitChannelNameOf<Tail>}`
    : ChannelSegment<Pattern>

type ChannelPatternOf<Export> = Export extends { readonly kind: 'knit-channel', readonly name: infer Pattern extends string } ? Pattern : never

/**
 * `{ '<pattern>': params }` for every `defineChannel()` exported from a channels barrel.
 * @signature type KnitChannelsOf<Modules> = { [pattern: string]: KnitChannelParams<pattern> }
 */
export type KnitChannelsOf<Modules> = {
  [Export in BarrelExports<Modules> as ChannelPatternOf<Export>]: KnitChannelParams<ChannelPatternOf<Export>>
}

/**
 * The project's channels by pattern: `KnitChannels['comments:post:{id}']` is `{ id: string }`.
 * @signature type KnitChannels = { [pattern: string]: KnitChannelParams<pattern> }
 */
export type KnitChannels = KnitChannelsOf<ProjectType<'channelModules', Record<never, never>>>

/** A registered channel pattern; `string` when the project declares none. */
export type KnitChannelPattern = OrString<keyof KnitChannels & string>

/**
 * A concrete channel name: matches one of the declared patterns
 * (`` `comments:post:${string}` ``). `string` when the project declares none.
 */
export type KnitChannelName = KnitChannelNameOf<KnitChannelPattern>

/**
 * Parameter type for a channel name `C` (a `const` type parameter): a string literal or template
 * has to match a declared pattern, a non-literal `string` passes unchecked.
 * @signature type KnitChannelInput<C extends string> = C // when C matches KnitChannelName, or is a plain string
 */
export type KnitChannelInput<C extends string> = string extends C ? string : C extends KnitChannelName ? C : KnitChannelName

// ---------------------------------------------------------------------------------------------
// Resources
// ---------------------------------------------------------------------------------------------

/** Anything with Drizzle's inferred row types (a `pgTable(...)`). */
export interface ResourceTableLike {
  /** The row type the table returns. */
  $inferSelect: object
  /** The values the table accepts on insert. */
  $inferInsert: object
}

/**
 * JSON over the wire: dates arrive as ISO strings.
 * @signature type ResourceJson<V> = V // with Date → string, recursively
 */
export type ResourceJson<V> = V extends Date
  ? string
  : V extends readonly (infer I)[]
    ? ResourceJson<I>[]
    : V extends object
      ? { [K in keyof V]: ResourceJson<V[K]> }
      : V

/** A row as the resource returns it. `Extra` adds fields that `serialize()` puts on top. */
export type ResourceRow<T extends ResourceTableLike, Extra extends object = Record<never, never>> = ResourceJson<T['$inferSelect']> & Extra

/**
 * Request body for create/update (dates may be ISO strings).
 * @signature type ResourceInput<T extends ResourceTableLike> = Partial<T['$inferInsert']> // Date fields also accept string
 */
export type ResourceInput<T extends ResourceTableLike> = {
  [K in keyof T['$inferInsert']]?: T['$inferInsert'][K] extends Date | null | undefined
    ? T['$inferInsert'][K] | string
    : T['$inferInsert'][K]
}

/**
 * Type-only facts `defineResource()` records about a resource (never present at runtime):
 * its literal `filterFields` and what `serialize()` returns (`never` without a serializer).
 */
export interface KnitResourceTypeInfo<Filter extends string = string, Serialized = never> {
  /** Union of the resource's `filterFields`. */
  filterFields: Filter
  /** The return type of `serialize()`, or `never`. */
  serialized: Serialized
}

type ResourceSlugOf<Export> = Export extends { readonly kind: 'knit-resource', readonly slug: infer Slug extends string } ? Slug : never

type ResourceEntry<Export> = Export extends { readonly kind: 'knit-resource', readonly table: infer Table extends ResourceTableLike }
  ? {
      /** The Drizzle table behind the resource. */
      table: Table
      /** A row as the API returns it: `serialize()`'s output, else the table's columns; as JSON. */
      row: Export extends { readonly '~types'?: KnitResourceTypeInfo<string, infer Serialized> | undefined }
        ? [Serialized] extends [never] ? ResourceJson<Table['$inferSelect']> : ResourceJson<Serialized>
        : ResourceJson<Table['$inferSelect']>
      /** Request body for create / update. */
      input: ResourceInput<Table>
      /** The resource's `filterFields` (`string` when they are not literal). */
      filterFields: Export extends { readonly '~types'?: KnitResourceTypeInfo<infer Filter, unknown> | undefined } ? Filter : string
    }
  : never

/**
 * `{ '<slug>': { table, row, input, filterFields } }` for every exported `defineResource()`.
 * @signature type KnitResourcesOf<Modules> = { [slug: string]: { table: PgTable, row: object, input: object, filterFields: string } }
 */
export type KnitResourcesOf<Modules> = {
  [Export in BarrelExports<Modules> as ResourceSlugOf<Export>]: ResourceEntry<Export>
}

/**
 * The project's public resources by slug: `Knit.Resources['comments']['row']` is a comment as the API returns it.
 * @signature type KnitResources = { [slug: string]: { table: PgTable, row: object, input: object, filterFields: string } }
 */
export type KnitResources = KnitResourcesOf<ProjectType<'resourceModules', Record<never, never>>>

/** A registered resource slug; `string` when the project has no resources. */
export type KnitResourceSlug = OrString<keyof KnitResources & string>

/**
 * What slug props accept: the known slugs (for autocompletion) and any other string.
 *
 * Spelled so that Vue's props compiler still reads `String` as the runtime type of a prop
 * (`<KnitModelForm resource>`): both members are visibly `string & …`, and `NonNullable<unknown>`
 * is `{}` without looking like an object type.
 */
export type KnitResourceSlugInput = (string & KnitResourceSlug) | (string & NonNullable<unknown>)

type ResourceFact<Slug extends string, Key extends string, Fallback> = Slug extends keyof KnitResources
  ? KnitResources[Slug] extends Record<Key, infer V> ? V : Fallback
  : Fallback

/** The table of a resource by slug. */
export type KnitResourceTable<Slug extends string> = ResourceFact<Slug, 'table', ResourceTableLike>
/** A row of a resource by slug, as the API returns it (`Record<string, unknown>` for unknown slugs). */
export type KnitResourceRow<Slug extends string> = ResourceFact<Slug, 'row', Record<string, unknown>>
/** The create / update body of a resource by slug. */
export type KnitResourceInput<Slug extends string> = ResourceFact<Slug, 'input', Record<string, unknown>>
/** The filterable fields of a resource by slug. */
// `Extract` keeps the result a `string` for a generic `Slug`, also when no resource has filter fields.
export type KnitResourceFilterField<Slug extends string> = Extract<ResourceFact<Slug, 'filterFields', string>, string>

/** Query keys a list accepts for filter field(s) `F`: the field, or a lookup (`createdAt__gte`). */
export type KnitResourceFilterKey<F extends string> = string extends F ? string : F | `${F}__${string}`
