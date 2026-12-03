/**
 * Runtime validation for admin writes, generated from the Drizzle table by drizzle-zod.
 */
import { createSchemaFactory } from 'drizzle-zod'
import type { PgTable } from 'drizzle-orm/pg-core'
import type { z } from 'zod'
import type { AdminValidationIssue } from '../../../shared/admin'
import type { IntrospectedModel } from './introspect'

// Forms send ISO strings for timestamps; coerce them to Date for Drizzle.
const { createInsertSchema, createUpdateSchema } = createSchemaFactory({ coerce: { date: true } })

type AnyObjectSchema = z.ZodObject<Record<string, z.ZodType>>

const cache = new WeakMap<IntrospectedModel, { insert: AnyObjectSchema, update: AnyObjectSchema }>()

function restrict(schema: AnyObjectSchema, writable: readonly string[]): AnyObjectSchema {
  const allowed = new Set(writable)
  const omit = Object.fromEntries(
    Object.keys(schema.shape).filter(k => !allowed.has(k)).map(k => [k, true] as const),
  ) as Record<string, true> & Record<number, never>
  // Unknown keys are stripped by default, so readonly/excluded fields can never be written.
  return schema.omit(omit)
}

export function adminSchemas(table: PgTable, model: IntrospectedModel): { insert: AnyObjectSchema, update: AnyObjectSchema } {
  let schemas = cache.get(model)
  if (!schemas) {
    schemas = {
      insert: restrict(createInsertSchema(table) as unknown as AnyObjectSchema, model.writableKeys),
      update: restrict(createUpdateSchema(table) as unknown as AnyObjectSchema, model.writableKeys),
    }
    cache.set(model, schemas)
  }
  return schemas
}

export function toIssues(error: z.ZodError): AdminValidationIssue[] {
  return error.issues.map(issue => ({
    path: issue.path.map(String).join('.'),
    message: issue.code === 'invalid_type' && /received undefined$/.test(issue.message) ? 'This field is required.' : issue.message,
  }))
}
