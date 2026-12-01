/**
 * Results of `knit check` and `knit doctor`: one line each, with a level, an optional hint (what
 * to do) and an optional error code (the page that explains it). Printed as icon lines, or as JSON
 * (`{ results, errors, warnings }`) for scripts and agents.
 */
import { consola } from 'consola'
import { errorDocsUrl, type KnitErrorCode } from '@knit-framework/core/errors'

export type Level = 'ok' | 'warn' | 'error'

export interface CheckResult {
  level: Level
  message: string
  hint?: string
  code?: KnitErrorCode
  docs?: string
}

/** Adds one result. `code`: the error code whose page explains the problem (docs/errors/<code>.md). */
export type Report = (level: Level, message: string, hint?: string, code?: KnitErrorCode) => void

const ICON: Record<Level, string> = { ok: '✔', warn: '⚠', error: '✖' }

/** A results list and the `report` function that fills it. */
export function createReport(): { results: CheckResult[], report: Report } {
  const results: CheckResult[] = []
  const report: Report = (level, message, hint, code) => {
    results.push({ level, message, ...(hint ? { hint } : {}), ...(code ? { code, docs: errorDocsUrl(code) } : {}) })
  }
  return { results, report }
}

/** Prints the results and sets the exit code (1 when there is an error). */
export function printReport(results: readonly CheckResult[], options: { json: boolean, success: string }): void {
  const errors = results.filter(r => r.level === 'error').length
  const warnings = results.filter(r => r.level === 'warn').length
  if (errors) process.exitCode = 1
  if (options.json) {
    console.log(JSON.stringify({ results, errors, warnings }, null, 2))
    return
  }
  for (const r of results) {
    console.log(` ${ICON[r.level]} ${r.message}${r.hint ? `\n     → ${r.hint}` : ''}${r.code ? `\n     → ${r.code}: ${r.docs}` : ''}`)
  }
  if (errors) consola.error(`${errors} error(s), ${warnings} warning(s).`)
  else consola.success(warnings ? `No errors (${warnings} warning(s)).` : options.success)
}
