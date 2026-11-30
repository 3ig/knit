import type { AdminFieldMeta, AdminModelMeta, AdminRow, AdminValidationIssue } from '#framework/admin-types'

const pad = (n: number): string => String(n).padStart(2, '0')

/** ISO string -> `YYYY-MM-DDTHH:mm` in the browser's local time (for `<input type="datetime-local">`). */
function toLocalDateTime(value: unknown): string {
  if (!value) return ''
  const d = new Date(String(value))
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Converts a row value from the API into the value a form widget edits. */
export function adminToFormValue(field: AdminFieldMeta, value: unknown): unknown {
  switch (field.widget) {
    case 'datetime':
      return toLocalDateTime(value)
    case 'date':
      return value ? String(value).slice(0, 10) : ''
    case 'json':
      return value === null || value === undefined ? '' : JSON.stringify(value, null, 2)
    case 'boolean':
      return Boolean(value)
    default:
      return value ?? (field.nullable ? null : '')
  }
}

export function adminInitialState(meta: AdminModelMeta, row: AdminRow | null | undefined): Record<string, unknown> {
  return Object.fromEntries(meta.fields.map(f => [f.key, adminToFormValue(f, row?.[f.key])]))
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || value === ''
}

/** Converts form state into an API payload; returns client-side issues (e.g. malformed JSON). */
export function adminBuildPayload(
  meta: AdminModelMeta,
  state: Record<string, unknown>,
): { payload: Record<string, unknown>, issues: AdminValidationIssue[] } {
  const payload: Record<string, unknown> = {}
  const issues: AdminValidationIssue[] = []
  const { t } = useNuxtApp().$i18n

  for (const field of meta.fields) {
    if (field.readonly) continue
    const value = state[field.key]

    if (field.widget === 'boolean') {
      payload[field.key] = Boolean(value)
      continue
    }
    if (isBlank(value)) {
      // Omit so DB defaults apply; send null to clear nullable fields.
      if (field.nullable) payload[field.key] = null
      continue
    }
    switch (field.widget) {
      case 'datetime': {
        const d = new Date(String(value))
        if (Number.isNaN(d.getTime())) issues.push({ path: field.key, message: t('knit.admin.form.invalidDateTime') })
        else payload[field.key] = d.toISOString()
        break
      }
      case 'json':
        try {
          payload[field.key] = JSON.parse(String(value))
        }
        catch {
          issues.push({ path: field.key, message: t('knit.admin.form.invalidJson') })
        }
        break
      case 'number':
        payload[field.key] = Number(value)
        break
      default:
        payload[field.key] = value
    }
  }
  return { payload, issues }
}

interface FetchErrorLike {
  statusCode?: number
  statusMessage?: string
  data?: { statusMessage?: string, message?: string, data?: { issues?: AdminValidationIssue[] } }
}

/**
 * Extracts validation issues and a human message from an `$fetch` error. Messages written by
 * the server stay as sent (English for framework errors); only the generic fallback is translated.
 */
export function adminParseError(error: unknown): { issues: AdminValidationIssue[], message: string } {
  const e = error as FetchErrorLike
  return {
    issues: e.data?.data?.issues ?? [],
    message: e.data?.statusMessage ?? e.data?.message ?? e.statusMessage ?? useNuxtApp().$i18n.t('knit.common.genericError'),
  }
}
