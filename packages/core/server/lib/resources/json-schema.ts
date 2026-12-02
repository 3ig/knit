/** zod → JSON Schema for the OpenAPI document (shared by resources and endpoints). */
import { z } from 'zod'

/** A JSON Schema object, as embedded in the OpenAPI document. */
export type JsonSchema = Record<string, unknown>

/** Draft 2020-12 JSON Schema for a zod schema; timestamps travel as ISO strings. */
export function toJsonSchema(schema: z.ZodType, io: 'input' | 'output'): JsonSchema {
  const json = z.toJSONSchema(schema, {
    target: 'draft-2020-12',
    io,
    unrepresentable: 'any',
    override: (ctx) => {
      if ((ctx.zodSchema as unknown as { _zod: { def: { type: string } } })._zod.def.type === 'date') {
        ctx.jsonSchema.type = 'string'
        ctx.jsonSchema.format = 'date-time'
      }
    },
  }) as JsonSchema
  delete json['$schema']
  return json
}
