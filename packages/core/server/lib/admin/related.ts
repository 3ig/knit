/**
 * Saving inline child rows (Django: `TabularInline` formsets) and many-to-many selections
 * for one parent row.
 */
import { and, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import type { AdminChangeMessage, AdminRelatedPayload, AdminValidationIssue } from '../../../shared/admin'
import type { InlineRuntime, IntrospectedModel, ManyToManyRuntime } from './introspect'
import type { AdminDatabase } from './registry'
import { adminSchemas, toIssues } from './validation'

const idSchema = z.union([z.string(), z.number()])

export const relatedPayloadSchema = z.object({
  inlines: z.record(z.string(), z.object({
    rows: z.array(z.object({ pk: idSchema.optional(), values: z.record(z.string(), z.unknown()) })).max(500),
    deleted: z.array(idSchema).max(500).default([]),
  })).optional(),
  manyToMany: z.record(z.string(), z.array(idSchema).max(2000)).optional(),
})

interface InlinePlan {
  inline: InlineRuntime
  inserts: Record<string, unknown>[]
  updates: { pk: string | number, values: Record<string, unknown> }[]
  deleted: (string | number)[]
}

interface ManyToManyPlan {
  m2m: ManyToManyRuntime
  ids: (string | number)[]
}

export interface RelatedPlan {
  inlines: InlinePlan[]
  manyToMany: ManyToManyPlan[]
}

function toKey(column: { dataType: string }, id: string | number): string | number {
  return column.dataType === 'number' ? Number(id) : String(id)
}

const normalize = (v: unknown): string => (v instanceof Date ? v.toISOString() : JSON.stringify(v ?? null))

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || value === ''
}

/** Validates a related payload; returns field issues (`inlines.<name>.<row>.<field>`) or a write plan. */
export function planRelated(info: IntrospectedModel, payload: AdminRelatedPayload): { issues: AdminValidationIssue[], plan: RelatedPlan } {
  const { inlines, manyToMany } = info.related()
  const issues: AdminValidationIssue[] = []
  const plan: RelatedPlan = { inlines: [], manyToMany: [] }

  for (const inline of inlines) {
    const input = payload.inlines?.[inline.meta.name]
    if (!input) continue
    const allowed = new Set(inline.meta.fields.map(f => f.key))
    const omitFk = { [inline.meta.fkField]: true } as Record<string, true> & Record<number, never>
    const schemas = adminSchemas(inline.table, inline.info)
    const insert = schemas.insert.omit(omitFk)
    const update = schemas.update.omit(omitFk)
    const step: InlinePlan = { inline, inserts: [], updates: [], deleted: [] }

    input.rows.forEach((row, index) => {
      const values = Object.fromEntries(Object.entries(row.values).filter(([k]) => allowed.has(k)))
      // Untouched "extra" rows are ignored, like Django's empty extra forms.
      if (row.pk === undefined && Object.values(values).every(v => isBlank(v) || v === false)) return
      const parsed = (row.pk === undefined ? insert : update).safeParse(values)
      if (!parsed.success) {
        for (const issue of toIssues(parsed.error)) {
          issues.push({ path: `inlines.${inline.meta.name}.${index}.${issue.path}`, message: issue.message })
        }
        return
      }
      if (row.pk === undefined) step.inserts.push(parsed.data)
      else step.updates.push({ pk: toKey(inline.info.primaryColumn, row.pk), values: parsed.data })
    })
    step.deleted = input.deleted.map(pk => toKey(inline.info.primaryColumn, pk))
    plan.inlines.push(step)
  }

  for (const m2m of manyToMany) {
    const ids = payload.manyToMany?.[m2m.meta.name]
    if (!ids) continue
    plan.manyToMany.push({ m2m, ids: [...new Set(ids.map(id => toKey(m2m.targetColumn, id)))] })
  }

  return { issues, plan }
}

/** Applies a plan in one transaction. Returns a change message (or `undefined` when nothing changed). */
export async function applyRelated(db: AdminDatabase, parentId: string | number, plan: RelatedPlan): Promise<AdminChangeMessage | undefined> {
  const message: AdminChangeMessage = {}
  await db.transaction(async (tx) => {
    for (const { inline, inserts, updates, deleted } of plan.inlines) {
      const { fkColumn, table, info, meta } = inline
      const pk = info.primaryColumn
      let removed = 0
      if (deleted.length) {
        removed = (await tx.delete(table).where(and(eq(fkColumn, parentId), inArray(pk, deleted))).returning({ id: pk })).length
      }
      let changed = 0
      const existing = updates.length
        ? await tx.select(info.columns).from(table).where(and(eq(fkColumn, parentId), inArray(pk, updates.map(u => u.pk))))
        : []
      const byPk = new Map(existing.map(r => [String((r as Record<string, unknown>)[info.meta.primaryKey]), r as Record<string, unknown>]))
      for (const { pk: id, values } of updates) {
        const before = byPk.get(String(id))
        if (!before || !Object.keys(values).some(k => normalize(before[k]) !== normalize(values[k]))) continue
        const rows = await tx.update(table).set(values).where(and(eq(fkColumn, parentId), eq(pk, id))).returning({ id: pk })
        changed += rows.length
      }
      if (inserts.length) {
        await tx.insert(table).values(inserts.map(values => ({ ...values, [meta.fkField]: parentId })))
      }
      if (inserts.length || changed || removed) {
        message.inlines = { ...message.inlines, [meta.label]: { added: inserts.length, changed, deleted: removed } }
      }
    }

    for (const { m2m, ids } of plan.manyToMany) {
      const current = await tx.select({ value: m2m.targetColumn }).from(m2m.through).where(eq(m2m.sourceColumn, parentId))
      const before = new Set(current.map(r => String(r.value)))
      const after = new Set(ids.map(String))
      if (before.size === after.size && [...after].every(v => before.has(v))) continue
      await tx.delete(m2m.through).where(eq(m2m.sourceColumn, parentId))
      if (ids.length) {
        await tx.insert(m2m.through).values(ids.map(id => ({ [m2m.sourceKey]: parentId, [m2m.targetKey]: id })))
      }
      message.manyToMany = [...(message.manyToMany ?? []), m2m.meta.label]
    }
  })
  return message.inlines || message.manyToMany ? message : undefined
}
