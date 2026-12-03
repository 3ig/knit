/**
 * Write validation: drizzle-zod schemas generated from the table
 * (same approach as the admin's `lib/admin/validation.ts`), then per-field validators.
 */
import { createSchemaFactory } from 'drizzle-zod'
import type { PgTable } from 'drizzle-orm/pg-core'
import type { z } from 'zod'
import { ValidationError, type FieldIssue } from './errors'
import type { ModelDatabase, ModelMeta } from './types'

// Forms and JSON send ISO strings for timestamps; coerce them to Date for Drizzle.
const { createInsertSchema, createUpdateSchema } = createSchemaFactory({ coerce: { date: true } })

type AnyObjectSchema = z.ZodObject<Record<string, z.ZodType>>

interface TableSchemas {
  insert: AnyObjectSchema
  update: AnyObjectSchema
  restricted: Map<string, { insert: AnyObjectSchema, update: AnyObjectSchema }>
}

const cache = new WeakMap<PgTable, TableSchemas>()

function restrict(schema: AnyObjectSchema, fields: readonly string[]): AnyObjectSchema {
  const allowed = new Set(fields)
  const omit = Object.fromEntries(
    Object.keys(schema.shape).filter(k => !allowed.has(k)).map(k => [k, true] as const),
  ) as Record<string, true> & Record<number, never>
  // Unknown keys are stripped by default, so fields outside the list can never be written.
  return schema.omit(omit)
}

/** @internal Insert/update schemas for `table`, optionally limited to `fields`. Cached. */
export function modelSchemas(table: PgTable, fields?: readonly string[]): { insert: AnyObjectSchema, update: AnyObjectSchema } {
  let schemas = cache.get(table)
  if (!schemas) {
    schemas = {
      insert: createInsertSchema(table) as unknown as AnyObjectSchema,
      update: createUpdateSchema(table) as unknown as AnyObjectSchema,
      restricted: new Map(),
    }
    cache.set(table, schemas)
  }
  if (!fields) return schemas
  const key = [...fields].sort().join('\u0000')
  let restricted = schemas.restricted.get(key)
  if (!restricted) {
    restricted = { insert: restrict(schemas.insert, fields), update: restrict(schemas.update, fields) }
    schemas.restricted.set(key, restricted)
  }
  return restricted
}

/** @internal Converts a Zod error into field issues (`path` joined with dots). */
export function zodIssues(error: z.ZodError): FieldIssue[] {
  return error.issues.map(issue => ({ path: issue.path.map(String).join('.'), message: issue.message }))
}

/** @internal Parses `input` with the insert or update schema, or throws a `ValidationError`. */
export function parseWrite(
  table: PgTable,
  mode: 'insert' | 'update',
  input: unknown,
  fields?: readonly string[],
): Record<string, unknown> {
  const parsed = modelSchemas(table, fields)[mode].safeParse(input ?? {})
  if (!parsed.success) throw new ValidationError(zodIssues(parsed.error))
  // Drop keys whose value is `undefined` so "not provided" never overwrites anything.
  return Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined))
}

/** @internal Runs the meta's field validators for `keys`, collecting every issue. */
export async function runFieldValidators(
  meta: ModelMeta<PgTable>,
  row: Record<string, unknown>,
  keys: Iterable<string>,
  info?: { db: ModelDatabase },
): Promise<FieldIssue[]> {
  const validators = (meta.validators ?? {}) as Record<string, readonly ((value: unknown, row: Record<string, unknown>, info: { db: ModelDatabase }) => unknown)[] | undefined>
  const issues: FieldIssue[] = []
  for (const key of keys) {
    for (const validate of validators[key] ?? []) {
      try {
        const message = await validate(row[key], row, info as { db: ModelDatabase })
        if (typeof message === 'string' && message) issues.push({ path: key, message })
      }
      catch (error) {
        if (!(error instanceof ValidationError)) throw error
        issues.push(...error.issues.map(i => ({ path: i.path || key, message: i.message })))
      }
    }
  }
  return issues
}
