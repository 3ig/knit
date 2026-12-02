/**
 * Soft delete is only as good as the reads that respect it. Every query in `server/` that reads a
 * model table chosen at runtime (`.from(model.table)`, `.from(table)`, …) must narrow it with one of
 * the helpers that AND in `notDeletedWhere()` (`useModel`'s `scoped()`, `adminScope()`,
 * `resolveScope()`, or `notDeletedWhere()` itself), or be listed below with the reason it may see
 * rows in the trash. Reads of core tables named directly (`knitTask`, `authGroup`, …) are not model
 * reads of user tables and are skipped.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { is } from 'drizzle-orm'
import { PgTable } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'
import * as coreSchema from '../../server/database/schema'

const root = join(import.meta.dirname, '../../server')
const CORE_TABLES = new Set(Object.entries(coreSchema).filter(([, value]) => is(value, PgTable)).map(([name]) => name))
const HELPERS = /\b(scoped|adminScope|resolveScope|notDeletedWhere|assertAdminRowAllowed)\(/

/** `<file>|<table expression>`: reads that may see the trash, and why. */
const ALLOWED: Record<string, string> = {
  // Labels for relation ids already on the page (the rows were read through adminScope).
  'api/_admin/[model]/index.get.ts|target.table': 'labels of ids from a scoped page',
  // The view rule re-reads rows by the ids a scoped query returned.
  'utils/admin.ts|table': 'filterViewRule loads rows by ids a scoped query returned',
  // The date bar's buckets: the caller passes adminScope() as `scope`.
  'lib/admin/filters.ts|model.table': 'adminDateHierarchy ANDs the scope its caller built with adminScope()',
  'lib/resources/service.ts|targetResource.table': 'filterViewRule loads choices by ids a scoped query returned',
  // History is kept for rows in the trash (and deleted rows): the row is checked with { deleted: 'include' }.
  'api/_admin/[model]/[id]/history.get.ts|model.table': 'history covers the trash; checked with assertAdminRowAllowed',
  // Join tables of many-to-many fields: rows of the join table itself, never soft-deleted.
  'api/_admin/[model]/[id]/_form.get.ts|m2m.through': 'many-to-many join table',
  'lib/admin/related.ts|m2m.through': 'many-to-many join table',
}

function files(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts'))
    .map(f => join(dir, f))
}

describe('reads of model tables respect soft delete', () => {
  it('every `.from(<runtime table>)` read uses a trash-aware helper, or is allow-listed with a reason', () => {
    const offenders: string[] = []
    const used = new Set<string>()
    for (const path of files(root)) {
      const source = readFileSync(path, 'utf8')
      const file = relative(root, path)
      // A query's `.from(` follows a call (`select(…)`) or starts a continuation line; skip comments.
      for (const match of source.matchAll(/(?:\)|\n[ \t]*)\.from\(\s*([A-Za-z_$][\w$.]*)\s*\)/g)) {
        const expression = match[1]!
        const line = source.slice(source.lastIndexOf('\n', match.index + 1) + 1, match.index + match[0].length)
        if (/^\s*(\*|\/\/)/.test(line) || CORE_TABLES.has(expression)) continue
        // The statement the read belongs to: a few lines around `.from(`.
        const window = source.slice(Math.max(0, match.index - 600), match.index + 500)
        const key = `${file}|${expression}`
        if (ALLOWED[key]) {
          used.add(key)
          continue
        }
        if (!HELPERS.test(window)) offenders.push(`${key} (line ${source.slice(0, match.index).split('\n').length})`)
      }
    }
    expect(offenders, 'Narrow these reads with notDeletedWhere()/adminScope()/resolveScope(), or allow-list them with a reason').toEqual([])
    // A stale entry would silently allow a new read in the same file.
    expect(Object.keys(ALLOWED).filter(key => !used.has(key))).toEqual([])
  })
})
