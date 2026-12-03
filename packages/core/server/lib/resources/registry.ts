import { getTableName } from 'drizzle-orm'
import type { PgTable } from 'drizzle-orm/pg-core'
import { isResource } from './define'
import type { ResourceDefinition } from './types'
import { knitError } from '../../../shared/errors'

const REGISTRY_KEY = Symbol.for('knit.resources.registry')

type Registry = Map<string, ResourceDefinition>

/** On globalThis so duplicated module instances (HMR, several bundles) share one registry. */
function registry(): Registry {
  const g = globalThis as typeof globalThis & { [REGISTRY_KEY]?: Registry }
  return (g[REGISTRY_KEY] ??= new Map())
}

/** Registers one resource. A different table under the same slug is an error. */
export function registerResource<T extends PgTable>(resource: ResourceDefinition<T>): void {
  const existing = registry().get(resource.slug)
  if (existing && existing.table !== resource.table && getTableName(existing.table) !== getTableName(resource.table)) {
    throw knitError('KNIT_E1503', `[knit:resources] Slug "${resource.slug}" is already used by table "${getTableName(existing.table)}".`)
  }
  registry().set(resource.slug, resource as unknown as ResourceDefinition)
}

/**
 * @internal
 * Registers every resource exported by the given modules (the generated `#knit/resources`
 * barrel). Returns the number of resources found.
 */
export function registerResourceModules(modules: Record<string, Record<string, unknown>>): number {
  let count = 0
  for (const mod of Object.values(modules)) {
    const seen = new Set<unknown>()
    for (const value of Object.values(mod)) {
      if (!isResource(value) || seen.has(value)) continue
      seen.add(value)
      registerResource(value)
      count++
    }
  }
  return count
}

/** The resource registered under `slug`, or `undefined`. */
export function getResource(slug: string): ResourceDefinition | undefined {
  return registry().get(slug)
}

/** Every registered resource. */
export function getResources(): ResourceDefinition[] {
  return [...registry().values()]
}

/** @internal The first resource exposing `table` (used for foreign-key `_choices`). */
export function findResourceForTable(table: PgTable): ResourceDefinition | undefined {
  const name = getTableName(table)
  return getResources().find(r => getTableName(r.table) === name)
}

/** @internal Empties the registry (tests). */
export function clearResources(): void {
  registry().clear()
}
