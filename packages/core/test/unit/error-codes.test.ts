import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'pathe'
import { describe, expect, it } from 'vitest'
import { ERROR_CODES, withErrorIndex, type ErrorCodeInfo, type KnitErrorCode } from '../../shared/error-codes'
import { getErrorCode, knitError, KnitError } from '../../shared/errors'
import { errorHelp } from '../../server/lib/logger/hints'

const repo = join(import.meta.dirname, '../../../..')
const pages = join(repo, 'docs/errors')
const codes = Object.keys(ERROR_CODES) as KnitErrorCode[]

/** Where Knit throws errors: every file here is scanned for uncoded throws and for code usage. */
const SOURCES = [
  'packages/core/kernel',
  'packages/core/server',
  'packages/core/shared',
  'packages/core/testing',
  'packages/core/admin.ts',
  'packages/cli/src',
  'packages/create-knit/index.mjs',
]
/**
 * A plain `throw new Error(` is allowed only for internal invariants (a bug in Knit, not a mistake
 * a developer can fix), marked with `// internal:` and the reason on the line before.
 */
const INTERNAL = /\/\/ internal:/

function* files(path: string): Generator<string> {
  if (!existsSync(path)) return
  if (statSync(path).isFile()) {
    if (/\.(ts|mjs|vue)$/.test(path) && !path.endsWith('.test.ts')) yield path
    return
  }
  for (const entry of readdirSync(path)) {
    if (entry === 'node_modules' || entry === '.nuxt') continue
    yield* files(join(path, entry))
  }
}

const sources = SOURCES.flatMap(path => [...files(join(repo, path))])

describe('error codes', () => {
  it('have a page each, headed with the code and its title', () => {
    const wrong = codes.flatMap((code) => {
      const file = join(pages, `${code}.md`)
      if (!existsSync(file)) return [`${code}: no docs/errors/${code}.md`]
      const text = readFileSync(file, 'utf8')
      const problems: string[] = []
      if (!text.startsWith(`# ${code}: ${ERROR_CODES[code].title}\n`)) problems.push(`${code}: the page must start with "# ${code}: ${ERROR_CODES[code].title}"`)
      if (text.includes('TODO')) problems.push(`${code}: the page still has a TODO`)
      return problems
    })
    expect(wrong).toEqual([])
  })

  it('every page in docs/errors is a registered code', () => {
    const extra = readdirSync(pages).filter(f => f.endsWith('.md') && f !== 'index.md' && f !== 'README.md' && !(f.slice(0, -3) in ERROR_CODES))
    expect(extra).toEqual([])
  })

  it('docs/errors/index.md lists them all (`pnpm docs:errors`)', () => {
    const index = readFileSync(join(pages, 'index.md'), 'utf8')
    expect(withErrorIndex(index) === index, 'Run `pnpm docs:errors`.').toBe(true)
  })

  it('every code is raised or reported somewhere', () => {
    const text = sources.filter(f => !f.endsWith('error-codes.ts')).map(f => readFileSync(f, 'utf8')).join('\n')
    const unused = codes.filter(code => !(ERROR_CODES[code] as ErrorCodeInfo).retired && !text.includes(code))
    expect(unused).toEqual([])
  })

  it('Knit code throws coded errors (plain Error only for marked internal invariants)', () => {
    const uncoded: string[] = []
    for (const file of sources) {
      const lines = readFileSync(file, 'utf8').split('\n')
      lines.forEach((line, i) => {
        if (!/throw new (?:Error|TypeError|RangeError)\(/.test(line)) return
        if (INTERNAL.test(line) || INTERNAL.test(lines[i - 1] ?? '')) return
        uncoded.push(`${relative(repo, file)}:${i + 1}: ${line.trim().slice(0, 100)}`)
      })
    }
    expect(uncoded, 'Throw knitError(\'KNIT_E…\', message) (shared/errors.ts), or mark an internal invariant with `// internal: <why>`').toEqual([])
  })
})

describe('KnitError', () => {
  it('carries its code and page', () => {
    const error = knitError('KNIT_E1203', 'Unknown migration "0009".')
    expect(error).toBeInstanceOf(KnitError)
    expect(error).toBeInstanceOf(Error)
    expect(error.code).toBe('KNIT_E1203')
    expect(error.docsUrl).toBe('https://3ig.github.io/knit/docs/errors/KNIT_E1203')
    expect(error.message).toBe('Unknown migration "0009".')
  })

  it('is found through wrapping errors and h3 data', () => {
    const wrapped = new Error('Failed query', { cause: knitError('KNIT_E1303', 'x') })
    expect(getErrorCode(wrapped)).toBe('KNIT_E1303')
    expect(getErrorCode({ statusCode: 500, data: { code: 'KNIT_E1601' } })).toBe('KNIT_E1601')
    expect(getErrorCode(new Error('plain'))).toBeUndefined()
    expect(getErrorCode({ code: 'ENOENT' })).toBeUndefined()
  })

  it('database errors Knit recognises get the code of their page', () => {
    const missing = new Error('Failed query', { cause: new Error('relation "blog_post" does not exist') })
    expect(errorHelp(missing)).toMatchObject({ code: 'KNIT_E1210' })
    expect(errorHelp(new Error('column "slug" does not exist'))).toMatchObject({ code: 'KNIT_E1211' })
  })
})
