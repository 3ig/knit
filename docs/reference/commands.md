# Commands and seeds

Custom `pnpm manage` commands and seed files. For concepts and examples, read the [guide](../cli.md#custom-management-commands).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/commands`

### ArgsDef

citty argument definitions: `{ name: { type: 'positional' | 'string' | 'boolean', required?, default?, description? } }`.

```ts
type ArgsDef = Record<string, ArgDef>;
```

`import { ArgsDef } from '@knit-framework/core/commands'`

[Source](https://github.com/3ig/knit/blob/main/node_modules/.pnpm/citty@0.2.2/node_modules/citty/dist/index.d.mts#L19)

### DefinedManageCommand

A command returned by `defineManageCommand()`.

```ts
type DefinedManageCommand<T extends ArgsDef = ArgsDef> = ManageCommandDefinition<T> & {
    readonly [MANAGE_COMMAND]: true;
};
```

`import { DefinedManageCommand } from '@knit-framework/core/commands'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/commands.ts#L81)

### defineManageCommand

Declares a custom `pnpm manage <name>` command. Default-export it from `<layer>/commands/<name>.ts`;
the file name is the command name. Built-in names can't be overridden.

```ts
function defineManageCommand<const T extends ArgsDef = ArgsDef>(definition: ManageCommandDefinition<T>): DefinedManageCommand<T>;
```

`import { defineManageCommand } from '@knit-framework/core/commands'`

| Parameter | Type | Description |
| --- | --- | --- |
| `definition` | `ManageCommandDefinition<T>` | `meta`, citty `args` and the `run` function. |

**Example**

```ts
// layers/shop/commands/restock.ts → pnpm manage restock mug
export default defineManageCommand({
  meta: { description: 'Put a product back in stock' },
  args: { slug: { type: 'positional', required: true } },
  async run({ args, db }) {
    const products = useModel(product, { db })
    const item = await products.get({ slug: args.slug })
    await products.update(item.id, { inStock: true })
  },
})
```

**Example**

```ts
// layers/shop/commands/restock.ts → pnpm manage restock mug
export default defineManageCommand({
  meta: { description: 'Put a product back in stock' },
  args: { slug: { type: 'positional', required: true } },
  async run({ args, db }) {
    const products = useModel(product, { db })
    const item = await products.get({ slug: args.slug })
    await products.update(item.id, { inStock: true })
  },
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/commands.ts#L103)

### defineSeed

Types a layer's `server/database/seed.ts` default export (run by `pnpm manage seed`).
Seeds should be idempotent: they may run more than once.

```ts
function defineSeed(seed: SeedFunction): SeedFunction;
```

`import { defineSeed } from '@knit-framework/core/commands'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/commands.ts#L133)

### ManageCommandContext

What a command's `run` receives.

```ts
interface ManageCommandContext<T extends ArgsDef> {
    args: ParsedArgs<T>;
    rawArgs: string[];
    db: ManageDatabase;
    schema: Record<string, unknown>;
    project: ManageProject;
}
```

`import { ManageCommandContext } from '@knit-framework/core/commands'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `args` | `ParsedArgs<T>` |  | Parsed arguments, typed from the command's `args`. |
| `rawArgs` | `string[]` |  | The arguments as given on the command line, after the command name. |
| `db` | `ManageDatabase` |  | The project database, opened with the merged schema. `useModel(table)` is bound to it. |
| `schema` | `Record<string, unknown>` |  | Every layer's tables, relations and enums, merged. |
| `project` | `ManageProject` |  | Paths and layers of the project. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/commands.ts#L51)

### ManageCommandDefinition

The object passed to `defineManageCommand()`.

```ts
interface ManageCommandDefinition<T extends ArgsDef = ArgsDef> {
    meta: {
        name?: string;
        description: string;
    };
    args?: T;
    run: (context: ManageCommandContext<T>) => void | Promise<void>;
}
```

`import { ManageCommandDefinition } from '@knit-framework/core/commands'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `meta` | `{ /** Defaults to the file name ('commands/publishpost.ts' -> 'publishpost'). */ name?: string description: string }` |  | Name and description shown by `pnpm manage help`. |
| `args?` | `T` |  | citty argument definitions; they type `args` in `run`. |
| `run` | `(context: ManageCommandContext<T>) => void | Promise<void>` |  | Runs the command. The database is opened before and closed after. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/commands.ts#L65)

### ManageDatabase

The database handed to commands and seeds: a Drizzle database with the merged schema.

```ts
type ManageDatabase = KnitDatabase<Record<string, unknown>>;
```

`import { ManageDatabase } from '@knit-framework/core/commands'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/commands.ts#L48)

### ManageLayer

A layer of the project.

```ts
interface ManageLayer {
    name: string;
    rootDir: string;
}
```

`import { ManageLayer } from '@knit-framework/core/commands'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` |  | Layer name (its directory name; `core` for Knit itself). |
| `rootDir` | `string` |  | Absolute path of the layer's directory. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/commands.ts#L22)

### ManageProject

What `manage` knows about the project.

```ts
interface ManageProject {
    root: string;
    appDir: string;
    layersDir: string;
    migrationsDir: string;
    dataDir: string;
    databaseUrl?: string;
    layers: ManageLayer[];
}
```

`import { ManageProject } from '@knit-framework/core/commands'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `root` | `string` |  | Workspace root (the directory holding the `knit` settings). |
| `appDir` | `string` |  | The app's directory (`apps/web`). |
| `layersDir` | `string` |  | Directory holding the project's layers (`layers`). |
| `migrationsDir` | `string` |  | Directory holding the project's migrations. |
| `dataDir` | `string` |  | PGlite data directory (unused when `databaseUrl` is set). |
| `databaseUrl?` | `string` |  | `DATABASE_URL`, when the project runs on Postgres. |
| `layers` | `ManageLayer[]` |  | Every layer, in install order (core first, the app last). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/commands.ts#L30)

### ParsedArgs

The parsed argument values, typed from an `ArgsDef`.

```ts
type ParsedArgs<T extends ArgsDef = ArgsDef> = RawArgs & {
    [K in keyof T]: ParsedArg<T[K]>;
} & {
    [K in keyof T as T[K] extends {
        alias: string;
    } ? T[K]["alias"] : never]: ParsedArg<T[K]>;
} & {
    [K in keyof T as T[K] extends {
        alias: string[];
    } ? T[K]["alias"][number] : never]: ParsedArg<T[K]>;
} & Record<string, string | number | boolean | string[]>;
```

`import { ParsedArgs } from '@knit-framework/core/commands'`

[Source](https://github.com/3ig/knit/blob/main/node_modules/.pnpm/citty@0.2.2/node_modules/citty/dist/index.d.mts#L45)

### SeedContext

What a seed function receives.

```ts
interface SeedContext {
    db: ManageDatabase;
    schema: Record<string, unknown>;
    project: ManageProject;
    layer: ManageLayer;
}
```

`import { SeedContext } from '@knit-framework/core/commands'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `db` | `ManageDatabase` |  | The project database, opened with the merged schema. |
| `schema` | `Record<string, unknown>` |  | Every layer's tables, relations and enums, merged. |
| `project` | `ManageProject` |  | Paths and layers of the project. |
| `layer` | `ManageLayer` |  | The layer whose seed is running. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/commands.ts#L115)

### SeedFunction

A layer's seed: fills the database with demo or reference rows.

```ts
type SeedFunction = (context: SeedContext) => Promise<void>;
```

`import { SeedFunction } from '@knit-framework/core/commands'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/commands.ts#L127)

## See also

- [API reference](index.md)
