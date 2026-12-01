# Project types

Types computed from your project: permissions, tasks, channels and resources, typed from what the project defines. For concepts and examples, read the [guide](../architecture.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

### KnitAppLabel

Union of the project's app labels (`'auth' | 'blog' | …`); `string` outside a project.

```ts
type KnitAppLabel = 'auth' | 'blog' | … // string outside a project
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L44)

### KnitChannelInput

Parameter type for a channel name `C` (a `const` type parameter): a string literal or template
has to match a declared pattern, a non-literal `string` passes unchecked.

```ts
type KnitChannelInput<C extends string> = C // when C matches KnitChannelName, or is a plain string
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L246)

### KnitChannelName

A concrete channel name: matches one of the declared patterns
(`` `comments:post:${string}` ``). `string` when the project declares none.

```ts
type KnitChannelName = KnitChannelNameOf<KnitChannelPattern>;
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L239)

### KnitChannelNameOf

`'comments:post:{id}'` → `` `comments:post:${string}` ``: the names a pattern stands for.

```ts
type KnitChannelNameOf<Pattern extends string> = string // Pattern with each {param} and * segment replaced by ${string}
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L210)

### KnitChannelParams

`'comments:post:{id}'` → `{ id: string }`; `*` segments add nothing.

```ts
type KnitChannelParams<Pattern extends string> = Record<param, string> // one key per {param} in Pattern
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L200)

### KnitChannelPattern

A registered channel pattern; `string` when the project declares none.

```ts
type KnitChannelPattern = OrString<keyof KnitChannels & string>;
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L233)

### KnitChannels

The project's channels by pattern: `KnitChannels['comments:post:{id}']` is `{ id: string }`.

```ts
type KnitChannels = { [pattern: string]: KnitChannelParams<pattern> }
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L230)

### KnitChannelsOf

`{ '<pattern>': params }` for every `defineChannel()` exported from a channels barrel.

```ts
type KnitChannelsOf<Modules> = { [pattern: string]: KnitChannelParams<pattern> }
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L222)

### KnitDynamicString

Accepts a non-literal `string` only: lets a name computed at runtime through, while a string
literal has to be one of the known names (see the overloads of `enqueue`, `useResource`).

```ts
type KnitDynamicString<S extends string> = string extends S ? S : never;
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L184)

### KnitJson

A value after `JSON.parse(JSON.stringify(value))`: what crosses the task queue.
Dates become strings and `undefined` becomes `null`, recursively.

```ts
type KnitJson<V> = V // with Date → string and undefined → null, recursively
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L128)

### KnitModelAction

The four actions every model gets a permission for (same as `MODEL_ACTIONS`).

```ts
type KnitModelAction = 'view' | 'add' | 'change' | 'delete';
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L38)

### KnitModelIdentity

`'blog_post'` → `{ app: 'blog', model: 'post' }`: the type-level twin of `modelIdentity()`.
The app is the longest label the table name starts with.

```ts
type KnitModelIdentity<Table extends string, Label extends string = KnitAppLabel> = { app: Label, model: string }
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L74)

### KnitModelPermissions

`'blog_post'` → `'blog.view_post' | 'blog.add_post' | 'blog.change_post' | 'blog.delete_post'`.

```ts
type KnitModelPermissions<Table extends string, Label extends string = KnitAppLabel> = `${app}.${KnitModelAction}_${model}`
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L88)

### KnitPermission

Every model permission of the project (`<label>.<view|add|change|delete>_<model>`), from the
table names of the merged schema. `string` outside a project.

```ts
type KnitPermission = 'blog.view_post' | 'blog.add_post' | … // string outside a project
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L100)

### KnitPermissionInput

What permission parameters accept: the known model permissions (for autocompletion) and any
other string, because custom permissions (`registerAdminModel(…, { customPermissions })`) are
only known at runtime.

```ts
type KnitPermissionInput = KnitPermission | (string & {});
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L111)

### KnitPermissionRule

A permission inside a resource / channel rule: the known ones, or any `<app>.<codename>`.
(Rule strings without a dot are the levels `'public' | 'authenticated' | 'staff' | 'superuser'`.)

```ts
type KnitPermissionRule = KnitPermission | (`${string}.${string}` & {});
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L117)

### KnitResourceFilterField

The filterable fields of a resource by slug.

```ts
type KnitResourceFilterField<Slug extends string> = Extract<ResourceFact<Slug, 'filterFields', string>, string>;
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L351)

### KnitResourceFilterKey

Query keys a list accepts for filter field(s) `F`: the field, or a lookup (`createdAt__gte`).

```ts
type KnitResourceFilterKey<F extends string> = string extends F ? string : F | `${F}__${string}`;
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L354)

### KnitResourceInput

The create / update body of a resource by slug.

```ts
type KnitResourceInput<Slug extends string> = ResourceFact<Slug, 'input', Record<string, unknown>>;
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L348)

### KnitResourceRow

A row of a resource by slug, as the API returns it (`Record<string, unknown>` for unknown slugs).

```ts
type KnitResourceRow<Slug extends string> = ResourceFact<Slug, 'row', Record<string, unknown>>;
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L346)

### KnitResources

The project's public resources by slug: `Knit.Resources['comments']['row']` is a comment as the API returns it.

```ts
type KnitResources = { [slug: string]: { table: PgTable, row: object, input: object, filterFields: string } }
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L325)

### KnitResourceSlug

A registered resource slug; `string` when the project has no resources.

```ts
type KnitResourceSlug = OrString<keyof KnitResources & string>;
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L328)

### KnitResourceSlugInput

What slug props accept: the known slugs (for autocompletion) and any other string.

Spelled so that Vue's props compiler still reads `String` as the runtime type of a prop
(`<KnitModelForm resource>`): both members are visibly `string & …`, and `NonNullable<unknown>`
is `{}` without looking like an object type.

```ts
type KnitResourceSlugInput = (string & KnitResourceSlug) | (string & NonNullable<unknown>);
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L337)

### KnitResourcesOf

`{ '<slug>': { table, row, input, filterFields } }` for every exported `defineResource()`.

```ts
type KnitResourcesOf<Modules> = { [slug: string]: { table: PgTable, row: object, input: object, filterFields: string } }
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L317)

### KnitResourceTable

The table of a resource by slug.

```ts
type KnitResourceTable<Slug extends string> = ResourceFact<Slug, 'table', ResourceTableLike>;
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L344)

### KnitResourceTypeInfo

Type-only facts `defineResource()` records about a resource (never present at runtime):
its literal `filterFields` and what `serialize()` returns (`never` without a serializer).

```ts
interface KnitResourceTypeInfo<Filter extends string = string, Serialized = never> {
    filterFields: Filter;
    serialized: Serialized;
}
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `filterFields` | `Filter` |  | Union of the resource's `filterFields`. |
| `serialized` | `Serialized` |  | The return type of `serialize()`, or `never`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L289)

### KnitTableNames

Database table names of a Drizzle schema object (relations and enums are skipped).

```ts
type KnitTableNames<Schema> = string // union of the table names in Schema
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L50)

### KnitTaskName

A registered task name; `string` when the project has no tasks (or outside a project).

```ts
type KnitTaskName = OrString<keyof KnitTasks & string>;
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L162)

### KnitTaskPayload

Payload of a task by name (`unknown` for names that are not known at compile time).

```ts
type KnitTaskPayload<Name extends string> = KnitTasks[Name]['payload'] // or unknown
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L168)

### KnitTaskResult

Return value of a task by name (`unknown` for names that are not known at compile time).

```ts
type KnitTaskResult<Name extends string> = KnitTasks[Name]['result'] // or unknown
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L176)

### KnitTasks

The project's tasks by name: `KnitTasks['blog.stats']['payload' | 'result']`.

```ts
type KnitTasks = { [taskName: string]: { payload: unknown, result: unknown } }
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L159)

### KnitTasksOf

`{ '<task name>': { payload, result } }` for every `defineTask()` exported from a tasks barrel.

```ts
type KnitTasksOf<Modules> = { [taskName: string]: { payload: unknown, result: unknown } }
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L151)

### ResourceInput

Request body for create/update (dates may be ISO strings).

```ts
type ResourceInput<T extends ResourceTableLike> = Partial<T['$inferInsert']> // Date fields also accept string
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L279)

### ResourceJson

JSON over the wire: dates arrive as ISO strings.

```ts
type ResourceJson<V> = V // with Date → string, recursively
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L264)

### ResourceRow

A row as the resource returns it. `Extra` adds fields that `serialize()` puts on top.

```ts
type ResourceRow<T extends ResourceTableLike, Extra extends object = Record<never, never>> = ResourceJson<T['$inferSelect']> & Extra;
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L273)

### ResourceTableLike

Anything with Drizzle's inferred row types (a `pgTable(...)`).

```ts
interface ResourceTableLike {
    $inferSelect: object;
    $inferInsert: object;
}
```

Global: also available as `Knit.<name>` without an import; or `import type { … } from '#knit/types'`.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `$inferSelect` | `object` |  | The row type the table returns. |
| `$inferInsert` | `object` |  | The values the table accepts on insert. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L253)

## See also

- [API reference](index.md)
