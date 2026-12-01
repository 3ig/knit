/**
 * Plain-language hints for errors newcomers (and agents) hit while building an app, logged next to
 * the error by the server and the `manage` CLI. Each hint says what to do, not just what broke, and
 * carries the code of the page that explains it (these errors come from Postgres or Drizzle, so
 * they can't carry a Knit code themselves).
 */
import { getErrorCode, type KnitErrorCode } from '../../../shared/errors'

/** The messages of an error and its `cause` chain (Drizzle wraps driver errors in "Failed query"). */
function messages(error: unknown): string[] {
  const out: string[] = []
  let current: unknown = error
  for (let depth = 0; current && depth < 5; depth++) {
    if (current instanceof Error) {
      out.push(current.message)
      current = current.cause
    }
    else {
      out.push(String(current))
      break
    }
  }
  return out
}

const HINTS: { test: RegExp, code: KnitErrorCode, hint: (match: RegExpMatchArray) => string }[] = [
  {
    test: /reading 'referencedTable'/,
    code: 'KNIT_E1304',
    hint: () => 'A relational query uses `with: { … }` for a relation that is not defined. Add '
      + '`export const xRelations = relations(table, ({ one, many }) => ({ … }))` next to the table in its schema.ts (see docs/models.md).',
  },
  {
    test: /(?<!of )relation "([^"]+)" does not exist/,
    code: 'KNIT_E1210',
    hint: m => `Table "${m[1]}" does not exist yet. Run \`pnpm manage makemigrations\`, then restart \`pnpm dev\` `
      + '(it applies pending migrations) or stop it and run `pnpm manage migrate`.',
  },
  {
    test: /column "([^"]+)"(?: of relation "[^"]+")? does not exist/,
    code: 'KNIT_E1211',
    hint: m => `Column "${m[1]}" is in your schema but not in the database. Run \`pnpm manage makemigrations\`, `
      + 'then restart `pnpm dev` or run `pnpm manage migrate`.',
  },
]

/** True when the error (or its cause) is Postgres' "relation … does not exist". */
export function isMissingTableError(error: unknown): boolean {
  return messages(error).some(m => /(?<!of )relation "[^"]+" does not exist/.test(m))
}

/** A hint for a known error, or `undefined`. */
export function errorHint(error: unknown): string | undefined {
  return errorHelp(error).hint
}

/**
 * What to print under an error: a hint for a known database error, and the Knit code of the page
 * that explains it (from a `KnitError`, or from the matching hint).
 */
export function errorHelp(error: unknown): { hint?: string, code?: KnitErrorCode } {
  const code = getErrorCode(error)
  for (const message of messages(error)) {
    for (const hint of HINTS) {
      const match = message.match(hint.test)
      if (match) return { hint: hint.hint(match), code: code ?? hint.code }
    }
  }
  return code ? { code } : {}
}
