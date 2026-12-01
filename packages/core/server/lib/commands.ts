/**
 * `@knit-framework/core/commands`: custom management commands and seed scripts for layers.
 *
 *   // layers/blog/commands/publishpost.ts  ->  pnpm manage publishpost <slug>
 *   export default defineManageCommand({
 *     meta: { description: 'Publish a post' },
 *     args: { slug: { type: 'positional', required: true } },
 *     async run({ args, db }) { … },
 *   })
 */
import type { ArgsDef, ParsedArgs } from 'citty'
import type { KnitDatabase } from './db'

export type {
  /** citty argument definitions: `{ name: { type: 'positional' | 'string' | 'boolean', required?, default?, description? } }`. */
  ArgsDef,
  /** The parsed argument values, typed from an `ArgsDef`. */
  ParsedArgs,
}

/** A layer of the project. */
export interface ManageLayer {
  /** Layer name (its directory name; `core` for Knit itself). */
  name: string
  /** Absolute path of the layer's directory. */
  rootDir: string
}

/** What `manage` knows about the project. */
export interface ManageProject {
  /** Workspace root (the directory holding the `knit` settings). */
  root: string
  /** The app's directory (`apps/web`). */
  appDir: string
  /** Directory holding the project's layers (`layers`). */
  layersDir: string
  /** Directory holding the project's migrations. */
  migrationsDir: string
  /** PGlite data directory (unused when `databaseUrl` is set). */
  dataDir: string
  /** `DATABASE_URL`, when the project runs on Postgres. */
  databaseUrl?: string
  /** Every layer, in install order (core first, the app last). */
  layers: ManageLayer[]
}

/** The database handed to commands and seeds: a Drizzle database with the merged schema. */
export type ManageDatabase = KnitDatabase<Record<string, unknown>>

/** What a command's `run` receives. */
export interface ManageCommandContext<T extends ArgsDef> {
  /** Parsed arguments, typed from the command's `args`. */
  args: ParsedArgs<T>
  /** The arguments as given on the command line, after the command name. */
  rawArgs: string[]
  /** The project database, opened with the merged schema. `useModel(table)` is bound to it. */
  db: ManageDatabase
  /** Every layer's tables, relations and enums, merged. */
  schema: Record<string, unknown>
  /** Paths and layers of the project. */
  project: ManageProject
}

/** The object passed to `defineManageCommand()`. */
export interface ManageCommandDefinition<T extends ArgsDef = ArgsDef> {
  /** Name and description shown by `pnpm manage help`. */
  meta: {
    /** Defaults to the file name (`commands/publishpost.ts` -> `publishpost`). */
    name?: string
    description: string
  }
  /** citty argument definitions; they type `args` in `run`. */
  args?: T
  /** Runs the command. The database is opened before and closed after. */
  run: (context: ManageCommandContext<T>) => void | Promise<void>
}

const MANAGE_COMMAND = Symbol.for('knit.manageCommand')

/** A command returned by `defineManageCommand()`. */
export type DefinedManageCommand<T extends ArgsDef = ArgsDef> = ManageCommandDefinition<T> & {
  readonly [MANAGE_COMMAND]: true
}

/**
 * Declares a custom `pnpm manage <name>` command. Default-export it from `<layer>/commands/<name>.ts`;
 * the file name is the command name. Built-in names can't be overridden.
 * @param definition `meta`, citty `args` and the `run` function.
 * @example
 * ```ts
 * // layers/shop/commands/restock.ts → pnpm manage restock mug
 * export default defineManageCommand({
 *   meta: { description: 'Put a product back in stock' },
 *   args: { slug: { type: 'positional', required: true } },
 *   async run({ args, db }) {
 *     const products = useModel(product, { db })
 *     const item = await products.get({ slug: args.slug })
 *     await products.update(item.id, { inStock: true })
 *   },
 * })
 * ```
 */
export function defineManageCommand<const T extends ArgsDef = ArgsDef>(
  definition: ManageCommandDefinition<T>,
): DefinedManageCommand<T> {
  return Object.assign(definition, { [MANAGE_COMMAND]: true as const })
}

/** @internal True if `value` was returned by `defineManageCommand()` (used by the CLI to load commands). */
export function isManageCommand(value: unknown): value is DefinedManageCommand {
  return typeof value === 'object' && value !== null && (value as Record<symbol, unknown>)[MANAGE_COMMAND] === true
}

/** What a seed function receives. */
export interface SeedContext {
  /** The project database, opened with the merged schema. */
  db: ManageDatabase
  /** Every layer's tables, relations and enums, merged. */
  schema: Record<string, unknown>
  /** Paths and layers of the project. */
  project: ManageProject
  /** The layer whose seed is running. */
  layer: ManageLayer
}

/** A layer's seed: fills the database with demo or reference rows. */
export type SeedFunction = (context: SeedContext) => Promise<void>

/**
 * Types a layer's `server/database/seed.ts` default export (run by `pnpm manage seed`).
 * Seeds should be idempotent: they may run more than once.
 */
export function defineSeed(seed: SeedFunction): SeedFunction {
  return seed
}
