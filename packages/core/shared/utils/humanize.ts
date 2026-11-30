/**
 * Django `django.contrib.humanize` (plus a few built-in template filters), auto-imported in both
 * the app and the server. Output is English and locale-independent, so SSR and hydration agree.
 *
 * Time-relative helpers (`naturaltime`, `naturalday`) depend on "now": render them client-side
 * (or pass the same `now` on both sides) if exact hydration matters.
 */

export type DateInput = Date | string | number

function toDate(value: DateInput): Date {
  return value instanceof Date ? value : new Date(value)
}

const TIME_UNITS: readonly [name: string, seconds: number][] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
]

function plural(count: number, unit: string): string {
  return `${count} ${unit}${count === 1 ? '' : 's'}`
}

/**
 * Relative time, like Django's `naturaltime`: "now", "29 seconds ago", "a minute ago",
 * "an hour ago", "2 days, 3 hours ago", "3 minutes from now".
 */
export function naturaltime(value: DateInput, now: DateInput = new Date()): string {
  const date = toDate(value)
  if (Number.isNaN(date.getTime())) return ''
  const deltaSeconds = Math.round((toDate(now).getTime() - date.getTime()) / 1000)
  const future = deltaSeconds < 0
  const seconds = Math.abs(deltaSeconds)
  const suffix = future ? 'from now' : 'ago'
  if (seconds < 1) return 'now'
  if (seconds < 60) return seconds === 1 ? `a second ${suffix}` : `${seconds} seconds ${suffix}`
  if (seconds < 3600) {
    const minutes = Math.floor(seconds / 60)
    return minutes === 1 ? `a minute ${suffix}` : `${minutes} minutes ${suffix}`
  }
  if (seconds < 86400) {
    const hours = Math.floor(seconds / 3600)
    return hours === 1 ? `an hour ${suffix}` : `${hours} hours ${suffix}`
  }
  // Like Django's timesince: the two largest adjacent units.
  const index = TIME_UNITS.findIndex(([, size]) => seconds >= size)
  const [unit, size] = TIME_UNITS[index]!
  const count = Math.floor(seconds / size)
  const parts = [plural(count, unit)]
  const next = TIME_UNITS[index + 1]
  if (next) {
    const rest = Math.floor((seconds - count * size) / next[1])
    if (rest > 0) parts.push(plural(rest, next[0]))
  }
  return `${parts.join(', ')} ${suffix}`
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

/**
 * "today", "yesterday" or "tomorrow" relative to `now`; otherwise a short date
 * ("Nov 30, 2026"), formatted with `options` (Intl, `en-US`).
 */
export function naturalday(
  value: DateInput,
  now: DateInput = new Date(),
  options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' },
): string {
  const date = toDate(value)
  if (Number.isNaN(date.getTime())) return ''
  const today = toDate(now)
  if (sameDay(date, today)) return 'today'
  const offset = (days: number): Date => new Date(today.getFullYear(), today.getMonth(), today.getDate() + days)
  if (sameDay(date, offset(-1))) return 'yesterday'
  if (sameDay(date, offset(1))) return 'tomorrow'
  return new Intl.DateTimeFormat('en-US', options).format(date)
}

/** Thousands separators: 4500 → "4,500", 1234567.891 → "1,234,567.891". */
export function intcomma(value: number | string): string {
  const text = String(value)
  const match = /^(-?)(\d+)(\.\d+)?$/.exec(text.trim())
  if (!match) return text
  const [, sign, int, frac] = match
  return `${sign}${int!.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${frac ?? ''}`
}

const INTWORD_UNITS: readonly [name: string, exponent: number][] = [
  ['decillion', 33],
  ['nonillion', 30],
  ['octillion', 27],
  ['septillion', 24],
  ['sextillion', 21],
  ['quintillion', 18],
  ['quadrillion', 15],
  ['trillion', 12],
  ['billion', 9],
  ['million', 6],
]

/** Large numbers in words: 1000000 → "1.0 million", 1200000000 → "1.2 billion". Below a million: unchanged. */
export function intword(value: number): string {
  const abs = Math.abs(value)
  if (!Number.isFinite(value) || abs < 1e6) return String(value)
  for (const [name, exponent] of INTWORD_UNITS) {
    const size = 10 ** exponent
    if (abs >= size) return `${(value / size).toFixed(1)} ${name}`
  }
  return String(value)
}

const SIZE_UNITS = ['KB', 'MB', 'GB', 'TB', 'PB'] as const

/** Human file size (1024-based, like Django): "0 bytes", "1 byte", "102 bytes", "13.0 KB", "4.1 MB". */
export function filesizeformat(bytes: number): string {
  if (!Number.isFinite(bytes)) return '0 bytes'
  const sign = bytes < 0 ? '-' : ''
  let size = Math.abs(bytes)
  if (size < 1024) return `${sign}${Math.trunc(size)} ${Math.trunc(size) === 1 ? 'byte' : 'bytes'}`
  let unit: string = SIZE_UNITS[0]
  for (const candidate of SIZE_UNITS) {
    size /= 1024
    unit = candidate
    if (size < 1024) break
  }
  return `${sign}${size.toFixed(1)} ${unit}`
}

/**
 * Plural suffix, like Django's `pluralize` filter: `vote${pluralize(n)}`, `class${pluralize(n, 'es')}`,
 * `cand${pluralize(n, 'y,ies')}`. Accepts a count or anything with a `length`.
 */
export function pluralize(value: number | { length: number }, suffix = 's'): string {
  const count = typeof value === 'number' ? value : value.length
  const [singular, pluralForm] = suffix.includes(',') ? suffix.split(',', 2) as [string, string] : ['', suffix]
  return count === 1 ? singular : pluralForm
}

/** Keeps the first `count` words: truncatewords('Joel is a slug', 2) → "Joel is …". */
export function truncatewords(text: string, count: number): string {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length <= count) return words.join(' ')
  return `${words.slice(0, Math.max(0, count)).join(' ')} …`
}

/** English ordinal: 1 → "1st", 2 → "2nd", 11 → "11th", 23 → "23rd". */
export function ordinal(value: number): string {
  const n = Math.trunc(value)
  const mod100 = Math.abs(n) % 100
  const mod10 = Math.abs(n) % 10
  const suffix = mod100 >= 11 && mod100 <= 13 ? 'th' : mod10 === 1 ? 'st' : mod10 === 2 ? 'nd' : mod10 === 3 ? 'rd' : 'th'
  return `${n}${suffix}`
}
