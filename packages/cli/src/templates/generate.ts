/** The parts of `knit generate` that don't need a project: kinds, name rules, writing files. */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'pathe'
import { GENERATE_KINDS, type GenerateKind } from './files'
import { knitError } from '@knit-framework/core/errors'

export const NAME_RULE = 'lowercase letters, digits and single hyphens, starting with a letter (e.g. `order-items`)'
const NAME_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

/** Kinds that are about one model and take `--table`. */
export const TABLE_KINDS: readonly GenerateKind[] = ['resource', 'test', 'page']

export function parseKind(value: string): GenerateKind {
  const kind = GENERATE_KINDS.find(k => k === value)
  if (!kind) throw knitError('KNIT_E2001', `Unknown kind "${value}". Use one of: ${GENERATE_KINDS.join(', ')}.`)
  return kind
}

/** Names become file names, URL segments and identifiers, so one strict spelling is accepted. */
export function assertName(what: string, value: string): string {
  if (!NAME_RE.test(value)) throw knitError('KNIT_E2001', `Invalid ${what} "${value}": use ${NAME_RULE}.`)
  return value
}

/** Throws when any of `paths` (relative to `baseDir`) already exists. */
export function assertNewFiles(baseDir: string, paths: readonly string[]): void {
  const existing = paths.filter(file => existsSync(join(baseDir, file)))
  if (existing.length) {
    throw knitError('KNIT_E2004', `${existing.map(file => relative(process.cwd(), join(baseDir, file))).join(', ')} already exists. Not overwriting: delete it first, or pick another name.`)
  }
}

/**
 * Writes new files under `baseDir`. Nothing is written when any of them exists:
 * `generate` never overwrites.
 */
export function writeNewFiles(baseDir: string, files: Record<string, string>): string[] {
  assertNewFiles(baseDir, Object.keys(files))
  for (const [file, contents] of Object.entries(files)) {
    const target = join(baseDir, file)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, contents, { flag: 'wx' })
  }
  return Object.keys(files)
}

/** The resource in `source` that serves `exportName`, if the file defines one. */
export function resourceInSource(source: string, exportName: string, tableName: string): { slug: string, search: boolean } | undefined {
  if (!new RegExp(`defineResource\\(\\s*${exportName}\\b`).test(source)) return undefined
  const slug = /\bslug:\s*['"]([^'"]+)['"]/.exec(source)?.[1]
  // Without `slug`, a resource is served under its table name.
  return { slug: slug ?? tableName, search: /\bsearchFields:\s*\[\s*['"]/.test(source) }
}
