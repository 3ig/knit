/**
 * The Knit tab in Nuxt DevTools (dev only): the page at `/__knit/devtools` and the JSON it reads.
 * Shared by the dev server (server/handlers/dev-tools.ts) and the page (app/devtools/page.vue).
 *
 * @internal
 */
import type { RecentError, RecentMail, RecentTaskRun } from '../server/lib/dev/recent'

export type { RecentError, RecentMail, RecentTaskRun }

/** The page Nuxt DevTools frames. Mounted only under `nuxt dev`. */
export const DEVTOOLS_PAGE_PATH = '/__knit/devtools'

/** The page's JSON routes, mounted only under `nuxt dev` next to the dev bridge. */
export const DEVTOOLS_ROUTES = {
  overview: '/api/_knit/dev/overview',
  runTask: '/api/_knit/dev/run-task',
  migrate: '/api/_knit/dev/migrate',
} as const

/** httpOnly, SameSite=Strict cookie holding the dev token, set when the page loads. */
export const DEVTOOLS_COOKIE = 'knit_devtools'

/** A page, as Nuxt resolved it at build time. */
export interface DevPageRoute {
  path: string
  /** The file, relative to the project. */
  file: string
  layer: string
}

/** A Nitro route: a file in a layer's `server/api` / `server/routes`, or a handler a module added. */
export interface DevServerRoute {
  /** `GET`, `POST`, … or `ANY`. */
  method: string
  path: string
  /** The file, relative to the project. */
  file: string
  layer: string
  /** `file` for `server/api` / `server/routes` files, `module` for handlers added by modules. */
  source: 'file' | 'module'
}

/** What the build captured (`#knit/dev-routes`). */
export interface DevRoutesManifest {
  pages: DevPageRoute[]
  handlers: DevServerRoute[]
}

/** One table of the merged schema. */
export interface DevModelInfo {
  table: string
  /** The model's name (`verboseName`). */
  name: string
  /** `/admin/<slug>`, when the table is registered in the admin. */
  adminSlug: string | null
  fields: number
  policy: boolean
  /** The soft-delete field, if any. */
  softDelete: string | null
  history: boolean
  /** The search-vector field, if any. */
  search: string | null
  /** `null` when the table could not be counted (not migrated yet). */
  rows: number | null
}

/** A server route, with the permission of its `defineEndpoint()` if it has one. */
export interface DevApiRoute extends DevServerRoute {
  permission?: string
  summary?: string
}

export interface DevResourceInfo {
  slug: string
  table: string
  url: string
  /** Action (`list`, `create`, …) → its rule, described. */
  permissions: Record<string, string>
}

export interface DevEndpointInfo {
  method: string
  path: string
  permission: string
  summary?: string
  file?: string
}

export interface DevTaskInfo {
  name: string
  description?: string
  schedule?: string
  timezone?: string
  maxAttempts?: number
}

export interface DevChannelInfo {
  /** The declared pattern. */
  name: string
  description?: string
  /** Who may subscribe, described. */
  authorize: string
  /** Open subscriptions in this process on channels matching the pattern. */
  subscribers: number
  /** Concrete channel names matching the pattern with at least one subscriber. */
  active: { name: string, subscribers: number }[]
}

export interface DevErrorInfo extends RecentError {
  /** The error code's documentation page. */
  docsUrl?: string
}

export interface DevMigrationsInfo {
  /** Every migration, oldest first; empty when `error` is set. */
  entries: { name: string, applied: boolean }[]
  pending: string[]
  /** Why the status could not be read. */
  error?: string
}

/** `GET /api/_knit/dev/overview`. */
export interface DevOverview {
  generatedAt: string
  models: DevModelInfo[]
  routes: {
    pages: DevPageRoute[]
    api: DevApiRoute[]
    resources: DevResourceInfo[]
    endpoints: DevEndpointInfo[]
  }
  tasks: {
    backend: 'immediate' | 'database'
    registered: DevTaskInfo[]
    /** Rows per status, with the database backend. */
    queue?: Record<string, number>
    runs: RecentTaskRun[]
  }
  mail: RecentMail[]
  realtime: {
    backend: string
    channels: DevChannelInfo[]
    /** Subscriptions on names that match no declared channel (should stay empty). */
    undeclared: { name: string, subscribers: number }[]
  }
  errors: DevErrorInfo[]
  migrations: DevMigrationsInfo
}

/** `POST /api/_knit/dev/run-task` with `{ name, payload? }`. */
export interface DevRunTaskResult {
  id: string | null
  name: string
  status: string
  error: string | null
}

/** `POST /api/_knit/dev/migrate`. */
export interface DevMigrateResult {
  applied: string[]
}
