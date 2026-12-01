/**
 * What the running dev server has done recently: errors, mail and task runs, kept in memory so a
 * coding agent can see them through the `knit` MCP server (`knit_errors`, `knit_outbox`,
 * `knit_tasks`, read over the dev bridge). Off unless `enableRecent()` was called, which only the
 * dev server does (server/plugins/0.logger.ts): production keeps nothing.
 *
 * @internal
 */

/** A server error, as logged. */
export interface RecentError {
  time: string
  status: number
  method?: string
  path?: string
  requestId?: string
  message: string
  stack?: string
  hint?: string
  code?: string
}

/** A sent email, with its body: dev only, it may contain sign-in links. */
export interface RecentMail {
  time: string
  mailer: string
  from: string
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  text?: string
  html?: string
}

/** One run of a task, in this process. */
export interface RecentTaskRun {
  time: string
  name: string
  id: string | null
  attempt: number
  ok: boolean
  ms: number
  error?: string
}

interface RecentKinds {
  errors: RecentError
  mail: RecentMail
  tasks: RecentTaskRun
}

const LIMITS: Record<keyof RecentKinds, number> = { errors: 100, mail: 50, tasks: 100 }
const KEY = Symbol.for('knit.dev.recent')

interface Store {
  enabled: boolean
  items: { [K in keyof RecentKinds]: RecentKinds[K][] }
}

function store(): Store {
  const g = globalThis as typeof globalThis & { [KEY]?: Store }
  return (g[KEY] ??= { enabled: false, items: { errors: [], mail: [], tasks: [] } })
}

/** Starts keeping recent items in this process (the dev server calls it). */
export function enableRecent(): void {
  store().enabled = true
}

export function recentEnabled(): boolean {
  return store().enabled
}

/** Keeps `item` (newest last), dropping the oldest beyond the limit. Does nothing unless enabled. */
export function recordRecent<K extends keyof RecentKinds>(kind: K, item: RecentKinds[K]): void {
  const s = store()
  if (!s.enabled) return
  const list = s.items[kind]
  list.push(item)
  if (list.length > LIMITS[kind]) list.splice(0, list.length - LIMITS[kind])
}

/** The kept items, newest first. */
export function recentItems<K extends keyof RecentKinds>(kind: K, limit = LIMITS[kind]): RecentKinds[K][] {
  return store().items[kind].slice(-limit).reverse()
}

export function clearRecent(kind?: keyof RecentKinds): void {
  const s = store()
  for (const k of kind ? [kind] : (Object.keys(s.items) as (keyof RecentKinds)[])) s.items[k].length = 0
}
