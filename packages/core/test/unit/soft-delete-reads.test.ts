/**
 * Soft delete is only as good as the reads that respect it. Every query in core's `server/` and in
 * the example blog's `server/` that reads a table which may be a soft-delete model must narrow it,
 * in that same statement, with one of the helpers that AND in `notDeletedWhere()` (`useModel`'s
 * `scoped()`, `adminScope()`, `resolveScope()`, or `notDeletedWhere()` itself), or be listed below
 * with the reason it may see rows in the trash.
 *
 * A read is `.from(<table>)`, a join (`.innerJoin(<table>, …)`, `.leftJoin(…)`, …), `$count(<table>, …)`
 * or `db.query.<table>.find…()`. `<table>` may be a table chosen at runtime (`model.table`, `table`)
 * or one named directly: a table named directly counts when its model has `softDelete` (the blog's
 * `post`), and is skipped otherwise (`knitTask`, `category`, …).
 *
 * "In that same statement" means the statement's own text, plus the declarations of the variables
 * it uses (`const where = and(await adminScope(…), …)` followed by `.where(where)` is one read).
 * A helper call that merely sits nearby in the file does not count.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { is } from 'drizzle-orm'
import { PgTable } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'
import * as blogSchema from '../../../../layers/example-blog/server/database/schema'
import * as coreSchema from '../../server/database/schema'
import { softDeleteColumnOf } from '../../server/lib/models'

const ROOTS: { dir: string, prefix: string }[] = [
  { dir: join(import.meta.dirname, '../../server'), prefix: '' },
  { dir: join(import.meta.dirname, '../../../../layers/example-blog/server'), prefix: 'example-blog:' },
]

/** Tables that code names directly, by export name: `post`, `tables.post`, `blogSchema.post`. */
const KNOWN_TABLES = new Map<string, PgTable>()
for (const [name, value] of Object.entries<unknown>({ ...coreSchema, ...blogSchema })) if (is(value, PgTable)) KNOWN_TABLES.set(name, value)
const HELPERS = /\b(scoped|adminScope|resolveScope|notDeletedWhere)\(/

/**
 * `<file>|<table expression>`: reads that may see the trash, how many of them the file has, and why.
 * One more unfiltered read of the same table in the same file fails the test.
 */
const ALLOWED: Record<string, { reads: number, reason: string }> = {
  // The date bar's buckets: the caller passes adminScope() as `scope`.
  'lib/admin/filters.ts|model.table': { reads: 1, reason: 'adminDateHierarchy ANDs the scope its caller built with adminScope()' },
  // The view rule re-reads full rows by the ids a scoped query returned.
  'lib/resources/service.ts|targetResource.table': { reads: 1, reason: 'filterViewRule loads choices by ids a scoped query returned' },
  'utils/admin.ts|table': { reads: 1, reason: 'filterViewRule loads rows by ids a scoped query returned' },
  // History is kept for rows in the trash: the row is read with the trash and then checked by
  // assertAdminRowAllowed(…, { deleted: 'include' }); a row that is gone is refused where a policy applies.
  'api/_admin/[model]/[id]/history.get.ts|model.table': { reads: 1, reason: 'history covers the trash; checked with assertAdminRowAllowed' },
  // The dashboard's counts: the scope is built with adminScope() in the loop above the query.
  'api/_admin/index.get.ts|model.table': { reads: 1, reason: 'counts within the adminScope() resolved for each model just before' },
  // Cursor pages: paginateCursor() and the resource list pass a `where` they built with scoped() / resolveScope().
  'lib/models/keyset.ts|table': { reads: 1, reason: 'keysetPage() receives a `where` its callers already scoped' },
  // The model service: `selectWhere()` gets a `where` its callers built with scoped().
  'lib/models/service.ts|t': { reads: 1, reason: 'selectWhere() receives a `where` its callers built with scoped()' },
  // Join tables of many-to-many fields: rows of the join table itself, never soft-deleted.
  'api/_admin/[model]/[id]/_form.get.ts|m2m.through': { reads: 1, reason: 'many-to-many join table' },
  'lib/admin/related.ts|m2m.through': { reads: 1, reason: 'many-to-many join table' },
  'utils/admin.ts|m2m.through': { reads: 1, reason: 'many-to-many join table' },
}

function files(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts'))
    .map(f => join(dir, f))
}

const OPENERS = new Set(['(', '[', '{'])
const CLOSERS = new Set([')', ']', '}'])

/** Whether the line starting at `index` continues a method chain (`.where(…)`, `?.x`), comment lines aside. */
function continuesChain(source: string, index: number): boolean {
  return /^(?:[ \t]*\/\/[^\n]*\n)*[ \t]*\??\./.test(source.slice(index, index + 600))
}

/**
 * The statement around `index`: from the start of its method chain to its end. It stops at the
 * bracket that encloses it, at a `,` or `;` on its own level (the next array item or argument), and
 * at a line break that does not continue the chain.
 */
function statementAround(source: string, index: number): { start: number, end: number } {
  let depth = 0
  let start = 0
  for (let i = index - 1; i >= 0; i--) {
    const char = source[i]!
    if (CLOSERS.has(char)) depth++
    else if (OPENERS.has(char)) {
      if (depth === 0) {
        start = i + 1
        break
      }
      depth--
    }
    else if (depth === 0 && (char === ',' || char === ';' || (char === '\n' && !continuesChain(source, i + 1)))) {
      start = i + 1
      break
    }
  }
  depth = 0
  let end = source.length
  for (let i = index; i < source.length; i++) {
    const char = source[i]!
    if (OPENERS.has(char)) depth++
    else if (CLOSERS.has(char)) {
      if (depth === 0) {
        end = i
        break
      }
      depth--
    }
    else if (depth === 0 && (char === ',' || char === ';' || (char === '\n' && !continuesChain(source, i + 1)))) {
      end = i
      break
    }
  }
  return { start, end }
}

/**
 * The statement's text plus, up to three levels deep, the declarations (`const where = …`) of the
 * variables it uses: the nearest one above the statement, in the same top-level function. The names
 * the statement itself declares (`const rows = …`) are not looked up: an earlier `rows` is another variable.
 */
function statementWithDeclarations(source: string, index: number, depth = 0, seen = new Set<number>()): string {
  const { start, end } = statementAround(source, index)
  if (seen.has(start)) return ''
  seen.add(start)
  const text = source.slice(start, end)
  if (depth >= 3) return text
  const parts = [text]
  const declared = new Set(/^\s*(?:const|let)\s+([^=]+)=/.exec(text)?.[1]?.match(/[A-Za-z_$][\w$]*/g) ?? [])
  for (const name of new Set(text.match(/(?<![.\w$])[A-Za-z_$][\w$]*/g) ?? [])) {
    if (declared.has(name)) continue
    const declaration = new RegExp(`\\b(?:const|let)\\s+${name.replace(/\$/g, '\\$')}\\s*(?::[^=\\n]+)?=(?!=|>)`, 'g')
    let nearest = -1
    for (const match of source.slice(0, start).matchAll(declaration)) nearest = match.index + match[0].length
    // A `}` in the first column between the two closes a top-level function: that is another scope.
    if (nearest >= 0 && !/\n\}/.test(source.slice(nearest, start))) parts.push(statementWithDeclarations(source, nearest, depth + 1, seen))
  }
  return parts.join('\n')
}

interface Read {
  /** The table expression: `model.table`, `post`, `tables.post`. */
  expression: string
  /** Where the read's call starts in the source. */
  index: number
}

const TABLE = String.raw`([A-Za-z_$][\w$.]*)`
const READS: RegExp[] = [
  // A query's `.from(` follows a call (`select(…)`) or starts a continuation line.
  new RegExp(String.raw`(?:\)|\n[ \t]*)\.from\(\s*${TABLE}\s*\)`, 'g'),
  new RegExp(String.raw`\.(?:inner|left|right|full|cross)Join\(\s*${TABLE}\s*[,)]`, 'g'),
  new RegExp(String.raw`\$count\(\s*${TABLE}\s*[,)]`, 'g'),
  // The relational query builder: `db.query.post.findMany({ … })`.
  new RegExp(String.raw`\.query\.${TABLE}\.find(?:Many|First)\(`, 'g'),
]

function readsOf(source: string): Read[] {
  const reads: Read[] = []
  for (const pattern of READS) {
    for (const match of source.matchAll(pattern)) {
      const line = source.slice(source.lastIndexOf('\n', match.index + 1) + 1, match.index + match[0].length)
      // Comments (and the examples inside them) are not queries.
      if (/^\s*(\*|\/\/|\/\*)/.test(line)) continue
      // Where the read's call starts (`.from(`, `.leftJoin(`, `$count(`, `.query.`): inside the statement, outside the call's own brackets.
      reads.push({ expression: match[1]!, index: match.index + match[0].search(/\.(?:from|\w+Join|query)\b|\$count/) })
    }
  }
  return reads.sort((a, b) => a.index - b.index)
}

/** A table named directly that is not a soft-delete model never has a trash to hide. */
function hasNoTrash(expression: string): boolean {
  const table = KNOWN_TABLES.get(expression.split('.').pop()!)
  return table !== undefined && !softDeleteColumnOf(table)
}

function scan(source: string, file: string): { key: string, line: number, ok: boolean }[] {
  return readsOf(source)
    .filter(read => !hasNoTrash(read.expression))
    .map(read => ({
      key: `${file}|${read.expression}`,
      line: source.slice(0, read.index).split('\n').length,
      ok: HELPERS.test(statementWithDeclarations(source, read.index)),
    }))
}

describe('reads of model tables respect soft delete', () => {
  it('the scanner sees every kind of read and wants the helper in the statement itself', () => {
    const source = [
      'const scope = await adminScope(event, model.table)',
      'const a = await db.select().from(model.table).where(eq(pk, id))',
      'const b = await db.select().from(model.table).where(and(eq(pk, id), scope))',
      'const [total, rows] = await Promise.all([',
      '  db.$count(table, where),',
      '  db.$count(table, and(where, notDeletedWhere(table))),',
      '])',
      'const c = await db.select().from(category)',
      '  .leftJoin(post, eq(post.categoryId, category.id))',
      'const d = await db.select().from(category)',
      '  .leftJoin(post, and(eq(post.categoryId, category.id), notDeletedWhere(post)))',
      'const e = await db.query.post.findMany({ where: eq(tables.post.published, true) })',
      'const f = await db.query.post.findMany({ where: and(eq(tables.post.published, true), notDeletedWhere(tables.post)) })',
      'const g = await db.select().from(tables.post)',
      '// const h = await db.select().from(post)',
      'const i = await db.select().from(comment).where(eq(comment.postId, 1))',
      'const scope = await db.select().from(model.table)',
      'const j = await db.select().from(model.table)',
      '  // a comment inside the chain',
      '  .where(notDeletedWhere(model.table))',
      '}',
      'const k = await db.select().from(model.table).where(scope)',
    ].join('\n')
    expect(scan(source, 'x.ts').map(r => `${r.line}:${r.key.split('|')[1]}:${r.ok ? 'ok' : 'unfiltered'}`)).toEqual([
      // A helper used two statements earlier does not cover this read…
      '2:model.table:unfiltered',
      // …but the declaration of a variable the statement uses does.
      '3:model.table:ok',
      '5:table:unfiltered',
      '6:table:ok',
      '9:post:unfiltered',
      '11:post:ok',
      '12:post:unfiltered',
      '13:post:ok',
      '14:tables.post:unfiltered',
      // Line 15 is a comment; `category` and `comment` (lines 8, 10, 16) have no soft delete.
      // A statement's own name is not looked up among earlier declarations (`scope`, line 1).
      '17:model.table:unfiltered',
      '18:model.table:ok',
      // `scope` was declared in another top-level function (the `}` on line 21 closed it).
      '22:model.table:unfiltered',
    ])
  })

  it('every read of a possible soft-delete model uses a trash-aware helper, or is allow-listed with a reason', () => {
    const offenders: string[] = []
    const used = new Map<string, number>()
    for (const { dir, prefix } of ROOTS) {
      for (const path of files(dir)) {
        for (const read of scan(readFileSync(path, 'utf8'), `${prefix}${relative(dir, path)}`)) {
          if (read.ok) continue
          const seen = (used.get(read.key) ?? 0) + 1
          used.set(read.key, seen)
          if (seen > (ALLOWED[read.key]?.reads ?? 0)) offenders.push(`${read.key} (line ${read.line})`)
        }
      }
    }
    expect(offenders, 'Narrow these reads with notDeletedWhere()/adminScope()/resolveScope() in the same statement, or allow-list them with a reason').toEqual([])
    // A stale entry (or a count that is too high) would silently allow a new read in the same file.
    expect(Object.entries(ALLOWED).filter(([key, { reads }]) => used.get(key) !== reads).map(([key]) => key)).toEqual([])
  })
})
