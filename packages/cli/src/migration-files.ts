/**
 * Edits drizzle-kit's migration folder: `<tag>.sql`, `meta/<NNNN>_snapshot.json` and
 * `meta/_journal.json`. Used by `removemigration` (the undo for a
 * `makemigrations` you didn't mean to run).
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'pathe'
import { knitError } from '@knit-framework/core/errors'

interface JournalFile {
  entries: { idx: number, when: number, tag: string }[]
  [key: string]: unknown
}

function journalPath(dir: string): string {
  return join(dir, 'meta', '_journal.json')
}

/** The newest migration's tag, or `undefined` when there are none. */
export function latestMigration(dir: string): string | undefined {
  if (!existsSync(journalPath(dir))) return undefined
  const journal = JSON.parse(readFileSync(journalPath(dir), 'utf8')) as JournalFile
  return journal.entries.at(-1)?.tag
}

/** True when `name` names `tag`: the full tag, its number (`0004`) or the part after it (`add_products`). */
export function matchesMigration(tag: string, name: string): boolean {
  const [num, ...rest] = tag.split('_')
  return tag === name || num === name || rest.join('_') === name
}

/**
 * Deletes the newest migration's SQL, snapshot and journal entry; returns the removed paths.
 * `name`, when given, must name that newest migration (older ones would break the snapshot chain).
 */
export function removeLatestMigration(dir: string, name?: string): { tag: string, removed: string[] } {
  const path = journalPath(dir)
  if (!existsSync(path)) throw knitError('KNIT_E1206', `No migrations in ${dir}.`)
  const journal = JSON.parse(readFileSync(path, 'utf8')) as JournalFile
  const last = journal.entries.at(-1)
  if (!last) throw knitError('KNIT_E1206', `No migrations in ${dir}.`)
  if (name && !matchesMigration(last.tag, name)) {
    throw knitError('KNIT_E1204', `Only the newest migration can be removed; that is ${last.tag}, not "${name}".`)
  }
  const removed: string[] = []
  for (const file of [join(dir, `${last.tag}.sql`), join(dir, 'meta', `${last.tag.split('_')[0]}_snapshot.json`)]) {
    if (existsSync(file)) {
      rmSync(file)
      removed.push(file)
    }
  }
  journal.entries.pop()
  // drizzle-kit's own formatting: 2 spaces, no trailing newline.
  writeFileSync(path, JSON.stringify(journal, null, 2))
  return { tag: last.tag, removed }
}
