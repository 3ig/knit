/**
 * Saving inline child rows and many-to-many selections for one parent row.
 */
import { and, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import type { AdminChangeMessage, AdminRelatedPayload, AdminValidationIssue } from '../../../shared/admin'
import { atomic, notDeletedWhere, useModel, ValidationError, type ModelActor, type ModelDatabase } from '../models'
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
  /** `index`: the row's position in the payload, for error paths. */
  inserts: { index: number, values: Record<string, unknown> }[]
  updates: { index: number, pk: string | number, values: Record<string, unknown> }[]
  deleted: (string | number)[]
}

interface ManyToManyPlan {
  m2m: ManyToManyRuntime
  /** The selection as sent: the target ids the form shows as selected. */
  ids: (string | number)[]
  /**
   * Linked target ids the user can't see (out of their scope, in the trash, a model they may not
   * view), so their form never listed them: these links are kept whatever `ids` says.
   */
  hidden?: (string | number)[]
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
      // Untouched "extra" rows are ignored.
      if (row.pk === undefined && Object.values(values).every(v => isBlank(v) || v === false)) return
      const parsed = (row.pk === undefined ? insert : update).safeParse(values)
      if (!parsed.success) {
        for (const issue of toIssues(parsed.error)) {
          issues.push({ path: `inlines.${inline.meta.name}.${index}.${issue.path}`, message: issue.message })
        }
        return
      }
      if (row.pk === undefined) step.inserts.push({ index, values: parsed.data })
      else step.updates.push({ index, pk: toKey(inline.info.primaryColumn, row.pk), values: parsed.data })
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

/** A model error on one inline row, with paths like `inlines.<name>.<row>.<field>`. */
function rowError(error: unknown, inline: InlineRuntime, index: number): unknown {
  if (!(error instanceof ValidationError)) return error
  return new ValidationError(error.issues.map(issue => ({ path: `inlines.${inline.meta.name}.${index}${issue.path ? `.${issue.path}` : ''}`, message: issue.message })))
}

/**
 * Applies a plan in one transaction. Each inline row is written through its own model's service
 * acting as `actor`, so the child model's validators, `clean()`, signals, `assignOwner` and row-level
 * policy apply as they do on its own form. A many-to-many selection adds and removes only the links
 * that differ, and never one listed in the plan's `hidden`. Returns a change message (or `undefined`
 * when nothing changed).
 */
export async function applyRelated(db: AdminDatabase, parentId: string | number, plan: RelatedPlan, actor: ModelActor): Promise<AdminChangeMessage | undefined> {
  const message: AdminChangeMessage = {}
  await atomic(db as unknown as ModelDatabase, async (tx) => {
    for (const { inline, inserts, updates, deleted } of plan.inlines) {
      const { fkColumn, table, info, meta } = inline
      const pk = info.primaryColumn
      const objects = useModel(table, { db: tx, actor })
      // Only rows of this parent: ids from another parent are ignored, not moved.
      const ofParent = async (ids: (string | number)[]): Promise<Map<string, Record<string, unknown>>> => {
        if (!ids.length) return new Map()
        const rows = await tx.select().from(table).where(and(eq(fkColumn, parentId), inArray(pk, ids), notDeletedWhere(table))) as Record<string, unknown>[]
        return new Map(rows.map(r => [String(r[info.meta.primaryKey]), r]))
      }

      let removed = 0
      const toDelete = await ofParent(deleted)
      for (const id of deleted) {
        if (!toDelete.has(String(id))) continue
        await objects.delete(id)
        removed++
      }

      let changed = 0
      const before = await ofParent(updates.map(u => u.pk))
      for (const { index, pk: id, values } of updates) {
        const row = before.get(String(id))
        if (!row || !Object.keys(values).some(k => normalize(row[k]) !== normalize(values[k]))) continue
        try {
          await objects.update(id, values, { fields: meta.fields.map(f => f.key) })
        }
        catch (error) {
          throw rowError(error, inline, index)
        }
        changed++
      }

      for (const { index, values } of inserts) {
        try {
          await objects.create({ ...values, [meta.fkField]: parentId }, { fields: [...meta.fields.map(f => f.key), meta.fkField] })
        }
        catch (error) {
          throw rowError(error, inline, index)
        }
      }
      if (inserts.length || changed || removed) {
        message.inlines = { ...message.inlines, [meta.label]: { added: inserts.length, changed, deleted: removed } }
      }
    }

    for (const { m2m, ids, hidden } of plan.manyToMany) {
      const current = await tx.select({ value: m2m.targetColumn }).from(m2m.through).where(eq(m2m.sourceColumn, parentId))
      const before = new Set(current.map(r => String(r.value)))
      const kept = new Set((hidden ?? []).map(String))
      const after = new Set(ids.map(String))
      // Only the difference is written: links the user can't see stay as they are.
      const removed = current.map(r => r.value as string | number).filter(id => !after.has(String(id)) && !kept.has(String(id)))
      const added = ids.filter(id => !before.has(String(id)))
      if (!removed.length && !added.length) continue
      if (removed.length) await tx.delete(m2m.through).where(and(eq(m2m.sourceColumn, parentId), inArray(m2m.targetColumn, removed)))
      if (added.length) {
        await tx.insert(m2m.through).values(added.map(id => ({ [m2m.sourceKey]: parentId, [m2m.targetKey]: id })))
      }
      message.manyToMany = [...(message.manyToMany ?? []), m2m.meta.label]
    }
  })
  return message.inlines || message.manyToMany ? message : undefined
}
