/**
 * Errors with a stable code and a page that explains them (`KNIT_E1203`,
 * https://3ig.github.io/knit/docs/errors/KNIT_E1203). The server's error log and the CLI print the
 * code and the link next to the message; agents look the code up with `knit_docs`.
 *
 * Throw them for mistakes a developer can fix: a wrong setting, a schema Knit can't use, an API
 * called the wrong way. Ordinary HTTP answers to a request (401, 403, 404, 422) keep using
 * `createError` and the model errors.
 *
 * No h3 or Nitro imports: the CLI uses this file.
 */
import { errorDocsUrl, isKnitErrorCode, type KnitErrorCode } from './error-codes'

export { ERROR_CODES, ERROR_DOCS_BASE, errorDocsUrl, isKnitErrorCode, type KnitErrorCode } from './error-codes'

/** Options for `KnitError` and `knitError()`. */
export interface KnitErrorOptions {
  /** The underlying error, kept as the error's `cause`. */
  cause?: unknown
}

/**
 * An error with a stable code and a docs page explaining it. Create one with `knitError()`.
 * Throw it for mistakes a developer can fix (a wrong setting, an API called the wrong way), not
 * for HTTP answers such as 401, 403, 404 or 422.
 */
export class KnitError extends Error {
  /** The stable code, e.g. `KNIT_E1203`. */
  readonly code: KnitErrorCode
  /** The page that explains the error and its fix. */
  readonly docsUrl: string

  constructor(code: KnitErrorCode, message: string, options: KnitErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause })
    this.name = 'KnitError'
    this.code = code
    this.docsUrl = errorDocsUrl(code)
  }
}

/**
 * Creates a `KnitError`: `throw knitError('KNIT_E1203', 'Unknown migration "0009".')`.
 * @param code A code from `ERROR_CODES`.
 * @param message What went wrong, specifically.
 * @param options `cause`: the underlying error.
 * @example
 * ```ts
 * import { knitError } from '@knit-framework/core/errors'
 *
 * if (!migration) throw knitError('KNIT_E1203', `Unknown migration "${name}".`)
 * ```
 */
export function knitError(code: KnitErrorCode, message: string, options?: KnitErrorOptions): KnitError {
  return new KnitError(code, message, options)
}

/**
 * The Knit error code of `error` or of an error in its `cause` chain (Drizzle and h3 wrap errors),
 * or `undefined`.
 * @example
 * ```ts
 * import { getErrorCode } from '@knit-framework/core/errors'
 *
 * try { await applyMigrations(db, dir) }
 * catch (error) {
 *   if (getErrorCode(error) === 'KNIT_E1203') console.warn('Unknown migration; check the folder.')
 *   else throw error
 * }
 * ```
 */
export function getErrorCode(error: unknown): KnitErrorCode | undefined {
  let current: unknown = error
  for (let depth = 0; current && depth < 6; depth++) {
    if (typeof current !== 'object') return undefined
    const { code, data, cause } = current as { code?: unknown, data?: { code?: unknown }, cause?: unknown }
    if (isKnitErrorCode(code)) return code
    if (isKnitErrorCode(data?.code)) return data.code
    current = cause
  }
  return undefined
}

/** `KNIT_E1203 · https://…/KNIT_E1203`, for printing under an error message. */
export function errorReference(code: KnitErrorCode): string {
  return `${code} · ${errorDocsUrl(code)}`
}
