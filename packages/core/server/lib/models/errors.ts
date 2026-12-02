/**
 * Typed model errors. They carry `statusCode` / `statusMessage` / `data` so that throwing one
 * from a Nitro handler produces the same 422 / 404 response shape as the admin API.
 */
import type { PgTable } from 'drizzle-orm/pg-core'
import { columnKeyForName } from './table'

/** One field-level problem. `path` is the field key (`''` for errors not tied to one field). */
export interface FieldIssue {
  /** Field key the issue belongs to (`''` for a row-level error; dotted for nested JSON paths). */
  path: string
  /** Human-readable message, shown next to the field. */
  message: string
}

/**
 * What `new ValidationError(…)` accepts: a message (row-level error), a list of issues, or a
 * `{ field: message | messages }` record.
 */
export type ValidationErrorInput =
  | string
  | readonly FieldIssue[]
  | Readonly<Record<string, string | readonly string[]>>

/**
 * Base class for model errors. h3 recognises errors by the static `__h3_error__` flag (without
 * importing h3, so this file stays usable from the CLI): thrown from a Nitro handler, the
 * status code, message and `data` reach the client as-is, in production too. A plain Error
 * would be masked as a 500 "Server Error" there.
 */
export abstract class ModelError extends Error {
  static readonly __h3_error__ = true
  abstract readonly statusCode: number
  abstract readonly statusMessage: string
  readonly fatal = false
  readonly unhandled = false
  data?: unknown

  toJSON(): { message: string, statusCode: number, statusMessage: string, data?: unknown } {
    return {
      message: this.message,
      statusCode: this.statusCode,
      statusMessage: this.statusMessage,
      ...(this.data === undefined ? {} : { data: this.data }),
    }
  }
}

/**
 * Thrown when a write fails validation; carries one issue per invalid field. Thrown from a route
 * it becomes a 422 response with `data.issues`, the same shape the admin API returns.
 *
 * @example
 * ```ts
 * defineModelMeta(tables.post, {
 *   clean(row) {
 *     if (row.published && !row.body) throw new ValidationError({ body: 'Required before publishing.' })
 *   },
 * })
 * ```
 */
export class ValidationError extends ModelError {
  readonly statusCode = 422
  readonly statusMessage = 'Validation failed'
  readonly issues: FieldIssue[]
  /** `{ issues }`: the same body the admin API returns for 422s. */
  declare data: { issues: FieldIssue[] }

  /**
   * - `new ValidationError('Message')`: a non-field error (`path: ''`).
   * - `new ValidationError({ slug: 'Taken', title: ['Too short', 'No emoji'] })`: per field.
   * - `new ValidationError([{ path, message }])`: raw issues.
   */
  constructor(input: ValidationErrorInput) {
    const issues = normalizeIssues(input)
    super(issues.map(i => (i.path ? `${i.path}: ${i.message}` : i.message)).join('; ') || 'Validation failed')
    this.name = 'ValidationError'
    this.issues = issues
    this.data = { issues }
  }

  /** The issues as `{ field: [messages] }`. */
  get fieldErrors(): Record<string, string[]> {
    const out: Record<string, string[]> = {}
    for (const issue of this.issues) (out[issue.path] ??= []).push(issue.message)
    return out
  }
}

function normalizeIssues(input: ValidationErrorInput): FieldIssue[] {
  if (typeof input === 'string') return [{ path: '', message: input }]
  if (Array.isArray(input)) return (input as readonly FieldIssue[]).map(i => ({ path: i.path, message: i.message }))
  const record = input as Readonly<Record<string, string | readonly string[]>>
  return Object.entries(record).flatMap(([path, messages]) =>
    (typeof messages === 'string' ? [messages] : messages).map(message => ({ path, message })),
  )
}

/** Thrown when no row matches. */
export class DoesNotExistError extends ModelError {
  readonly statusCode = 404
  readonly statusMessage: string

  constructor(readonly model: string) {
    super(`${model} matching query does not exist.`)
    this.name = 'DoesNotExistError'
    this.statusMessage = `${model} not found`
  }
}

/** Thrown when a row-level policy refuses a write (`useModel(table).as(actor)`): a 403. */
export class PermissionDeniedError extends ModelError {
  readonly statusCode = 403
  readonly statusMessage: string

  constructor(readonly model: string, readonly action: 'change' | 'delete' | 'create' | 'restore' | 'hardDelete') {
    const verb = action === 'hardDelete' ? 'permanently delete' : action
    super(`You may not ${verb} this ${model}.`)
    this.name = 'PermissionDeniedError'
    this.statusMessage = `You may not ${verb} this ${model}`
  }
}

/** Thrown when `get()` matches more than one row. */
export class MultipleObjectsReturnedError extends ModelError {
  readonly statusCode = 409
  readonly statusMessage: string

  constructor(readonly model: string) {
    super(`get() returned more than one ${model}.`)
    this.name = 'MultipleObjectsReturnedError'
    this.statusMessage = this.message
  }
}

const CONSTRAINT_MESSAGES: Record<string, string> = {
  '23505': 'Must be unique; this value is already in use.',
  '23503': 'References a record that does not exist (or is still referenced).',
  '23502': 'This field is required.',
  '23514': 'Violates a check constraint.',
}

/**
 * @internal
 * Maps Postgres constraint violations (unique, foreign key, not null, check) to a field-level
 * `ValidationError`. Returns `undefined` for any other error. Walks `cause` chains because
 * Drizzle wraps driver errors.
 */
export function constraintToValidationError(error: unknown, table: PgTable): ValidationError | undefined {
  const seen = new Set<unknown>()
  let current: unknown = error
  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current)
    const { code, detail, column, constraint } = current as {
      code?: string, detail?: string, column?: string, constraint?: string
    }
    const message = code ? CONSTRAINT_MESSAGES[code] : undefined
    if (message) {
      // Postgres names the column in `column` (NOT NULL) or in `detail` ("Key (slug)=(x) …").
      const sqlColumn = column ?? /Key \(([^)]+)\)/.exec(detail ?? '')?.[1]
      const path = (sqlColumn ? columnKeyForName(table, sqlColumn) : undefined)
        ?? columnKeyForName(table, constraint ?? '', { partial: true })
        ?? ''
      return new ValidationError([{ path, message: path ? message : (detail ?? message) }])
    }
    current = (current as { cause?: unknown }).cause
  }
  return undefined
}
