/**
 * What `knit upgrade` does for each Knit version: codemods (plain text rewrites of the project's
 * files) and the changes it can't make for you, printed at the end.
 *
 * Add a step for every release with a breaking change or an upgrade note (a unit test checks that
 * each CHANGELOG "Upgrade note" has one). Codemods must be safe to run twice and must only match
 * the old names, never user content that happens to look similar.
 */

export interface Codemod {
  title: string
  /** Which project files it reads (paths relative to the project root, `/` separators). */
  files: (path: string) => boolean
  /** The rewritten text; return it unchanged when there is nothing to do. */
  apply: (text: string, path: string) => string
}

export interface UpgradeStep {
  /** The version that introduced the change. */
  version: string
  codemods: Codemod[]
  /** What the developer has to do by hand (hosting settings, judgement calls). */
  manual: string[]
}

const CODE = /\.(?:ts|mts|cts|js|mjs|cjs|vue|tsx|jsx)$/
const ENV_LIKE = /(?:^|\/)(?:\.env[^/]*|[^/]*\.env(?:\.example)?|Dockerfile[^/]*|[^/]*\.ya?ml|[^/]*\.toml|[^/]*\.service|[^/]*\.sh|[^/]*\.json|Caddyfile)$/
const TEXT = /\.(?:ts|mts|cts|js|mjs|cjs|vue|tsx|jsx|json|ya?ml|toml|md|sh|service|txt|example)$|(?:^|\/)(?:Dockerfile[^/]*|\.env[^/]*|\.gitignore|Caddyfile)$/

const replace = (pattern: RegExp, to: string) => (text: string): string => text.replace(pattern, to)

export const UPGRADE_STEPS: UpgradeStep[] = [
  {
    version: '0.4.0',
    codemods: [
      { title: '`#framework/*` imports → `#knit/*`', files: p => CODE.test(p), apply: replace(/(['"])#framework\//g, '$1#knit/') },
      { title: '`Framework.Database` / `Framework.Schema` → `Knit.*`', files: p => CODE.test(p), apply: replace(/\bFramework\.(Database|Schema)\b/g, 'Knit.$1') },
      { title: '`NUXT_FRAMEWORK_*` → `NUXT_KNIT_*`', files: p => TEXT.test(p), apply: replace(/\bNUXT_FRAMEWORK_/g, 'NUXT_KNIT_') },
      { title: '`FRAMEWORK_SUPERUSER_PASSWORD` / `FRAMEWORK_NEW_PASSWORD` → `KNIT_*`', files: p => TEXT.test(p), apply: replace(/(?<![A-Z_])FRAMEWORK_(SUPERUSER|NEW)_PASSWORD\b/g, 'KNIT_$1_PASSWORD') },
      { title: '`/api/_framework/` routes → `/api/_knit/`', files: p => TEXT.test(p), apply: replace(/\/api\/_framework\//g, '/api/_knit/') },
      { title: '`.framework/` folder → `.knit/`', files: p => /(?:^|\/)\.gitignore$/.test(p) || ENV_LIKE.test(p), apply: replace(/(^|[\s/])\.framework\//gm, '$1.knit/') },
      { title: '`runtimeConfig.framework` → `runtimeConfig.knit`', files: p => CODE.test(p), apply: replace(/\b(useRuntimeConfig\(\)|runtimeConfig)\.framework\b/g, '$1.knit') },
      { title: '`--noinput` → `--no-input`', files: p => TEXT.test(p), apply: replace(/(manage\s+(?:createsuperuser|changepassword|flush)\b[^\n]*?)--noinput\b/g, '$1--no-input') },
      {
        title: 'package.json `"framework"` settings key → `"knit"`',
        files: p => p === 'package.json',
        apply: (text) => {
          const pkg = JSON.parse(text) as Record<string, unknown>
          if (!('framework' in pkg) || 'knit' in pkg) return text
          const renamed = Object.fromEntries(Object.entries(pkg).map(([key, value]) => [key === 'framework' ? 'knit' : key, value]))
          return `${JSON.stringify(renamed, null, 2)}\n`
        },
      },
    ],
    manual: [
      'Rename NUXT_FRAMEWORK_* and FRAMEWORK_*_PASSWORD variables at your hosting provider and in CI secrets (the codemod only changes files in the project).',
      'Update health checks and proxy rules from /api/_framework/* to /api/_knit/*.',
      'In nuxt.config.ts, move any `runtimeConfig: { framework: { … } }` block into `runtimeConfig.knit`.',
      '`enqueue(\'name\')` now requires the payload when the task declares one, and tasks, channels and resources are type-checked in the app: run `pnpm typecheck` and import `useModel` explicitly where it reports it.',
    ],
  },
  {
    version: '0.5.0',
    codemods: [],
    manual: [
      'An invalid setting now stops the server at startup. Run `pnpm manage check --deploy` with your production environment before deploying; it lists every value the check rejects.',
    ],
  },
  {
    version: '0.6.0',
    codemods: [],
    manual: [
      'Knit\'s `knit_task` table has a new `trace_context` column: the upgrade generated its migration; apply it with `pnpm manage migrate` (or `NUXT_KNIT_AUTO_MIGRATE=always`) before the new version runs tasks.',
    ],
  },
  {
    version: '0.7.0',
    codemods: [],
    manual: [
      'Sign-in options add the `auth_two_factor` and `auth_passkey` tables and the `auth_user.two_factor_enabled` column: the upgrade generated their migration; apply it with `pnpm manage migrate` (or `NUXT_KNIT_AUTO_MIGRATE=always`) before the new version serves sign-ins.',
      'Two-factor authentication is `optional` by default (users can turn it on at /accounts/security). For production, consider NUXT_KNIT_AUTH_TWO_FACTOR=staff so staff must enrol before using the admin; `pnpm manage check --deploy` reports it.',
    ],
  },
  {
    version: '0.7.1',
    codemods: [],
    manual: [
      'Knit\'s `knit_task` table has a new `locked_until` column (task leases): the upgrade generated its migration; apply it with `pnpm manage migrate` (or `NUXT_KNIT_AUTO_MIGRATE=always`) before the new version runs tasks.',
      'A task interrupted by a crash now counts as a failed attempt, and fails for good once it has used `maxAttempts`. Tasks whose worker can die mid-run on purpose (deploys) should be safe to run again, as before; give long tasks a `timeout` if they can hang.',
    ],
  },
  {
    version: '0.8.0',
    codemods: [],
    manual: [
      'Knit has a new `knit_history` table (change history): the upgrade generated its migration; apply it with `pnpm manage migrate` (or `NUXT_KNIT_AUTO_MIGRATE=always`).',
      'Code that sends model signals itself (`signals.postSave.send(...)` etc.) must now pass `actor` (`null` outside a request), and `soft` for the delete signals.',
      'If you turn on `softDelete` for a model, raw `useDB()` reads of it need `notDeletedWhere(table)`, and plain unique constraints should become partial unique indexes (`pnpm manage check` warns).',
    ],
  },
  {
    version: '0.9.0',
    codemods: [],
    manual: [
      'Knit has new `auth_organization`, `auth_member` and `auth_invitation` tables and an `auth_session.active_organization_id` column (organizations): the upgrade generated their migration; apply it with `pnpm manage migrate`. Organizations stay off until you set `NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED=true`.',
    ],
  },
  {
    version: '0.9.1',
    codemods: [],
    manual: [
      'Remove `NUXT_KNIT_AUTH_ORGANIZATIONS_CREATOR_ROLE=admin` from your environment files and hosting settings: the server no longer starts with it. An organization created under it has no owner; as a superuser, make one of its admins an owner in the admin.',
      '`hardDelete()` now deletes the row\'s change history too. To keep it, set `history: { purgeOnHardDelete: false }` on the model.',
      'A resource or admin registration that hides a column its search vector indexes now searches `searchFields` for `?q=` instead of the vector.',
      'To open the Knit DevTools tab from another device or through a tunnel, list the host name in `NUXT_KNIT_DEV_ALLOWED_HOSTS` (and in `vite.server.allowedHosts`).',
    ],
  },
  {
    version: '0.10.0',
    codemods: [],
    manual: [
      'Sessions are cached for 60 seconds: a ban, a revoked session or changed permissions reach a user\'s pages and `GET` requests within that time (writes and the admin API are stopped at once). Set `NUXT_KNIT_AUTH_SESSION_CACHE=0` to ask the database on every request, as before. A `GET` handler of yours that must never see a stale session can read it with `query: { disableCookieCache: true }` (docs/auth.md#session-cache).',
      '`migrate` now applies a migration that is older than the newest applied one (a branch merged late); before, it was skipped for good. Run `pnpm manage showmigrations` after upgrading: anything listed as pending will run on the next `migrate`.',
      'The admin now sorts a model by the `ordering` of its `defineModelMeta` when `registerAdminModel` sets none (it was newest first). To keep the old order, add `ordering: [\'-id\']` (your primary key) to `registerAdminModel`.',
    ],
  },
  {
    version: '0.11.0',
    codemods: [],
    manual: [
      'Knit has two new tables, `knit_api_token` (API tokens) and `knit_rate_limit` (rate limits): the upgrade generated their migration; apply it with `pnpm manage migrate`. Until then rate limits let every request through and log an error.',
      'Writes to resources and `defineEndpoint()` routes are now limited to 120 a minute per caller (token, signed-in user, else IP address), uploads to 30. Raise `NUXT_KNIT_RATE_LIMIT_WRITES` / `NUXT_KNIT_RATE_LIMIT_UPLOADS`, give a busy route its own `rateLimit`, or set `NUXT_KNIT_RATE_LIMIT_ENABLED=false` (docs/security.md#rate-limiting).',
      'Behind a reverse proxy, set `NUXT_BETTER_AUTH_TRUST_PROXY=true`: without it every anonymous visitor comes from the proxy\'s address and shares one rate limit.',
      'An end-to-end suite that makes more than 120 writes a minute as one user needs `NUXT_KNIT_RATE_LIMIT_ENABLED=false` before `setup()`.',
      'Password reset, verification and invitation emails are queued: a mail server that is down no longer fails the request. The failure is logged, or retried by the worker with `NUXT_KNIT_TASKS_BACKEND=database`.',
    ],
  },
  {
    version: '0.12.0',
    codemods: [],
    manual: [
      'With `NUXT_KNIT_STORAGE_DRIVER=s3`, uploads over 8 MiB are now sent as S3 multipart uploads: the access key needs `s3:AbortMultipartUpload` and `s3:ListMultipartUploadParts` besides `s3:PutObject` (docs/errors/KNIT_E1804.md).',
      'Uploaded files now answer `Range` requests, so `<audio>` and `<video>` can seek: a media route you added to get seeking can go, link to `fileUrl(file)` instead.',
    ],
  },
  {
    version: '0.13.0',
    codemods: [],
    manual: [
      'Sign-up is now off unless you turn it on (`knit.accounts.allowSignup` defaults to `false`). If visitors should create their own accounts, set `knit: { accounts: { allowSignup: true } }` in `apps/web/app/app.config.ts`; otherwise nothing to do. `knit.accounts.enabled: false` now closes sign-up too. `pnpm manage check --deploy` reports the result.',
    ],
  },
]

/** `1.2.3` → [1, 2, 3]; anything after the patch number (`-beta.1`) is ignored. */
function parts(version: string): [number, number, number] {
  const [major = 0, minor = 0, patch = 0] = version.split('-')[0]!.split('.').map(Number)
  return [major, minor, patch]
}

export function compareVersions(a: string, b: string): number {
  const x = parts(a)
  const y = parts(b)
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
}

/** The steps for an upgrade from `from` (exclusive) to `to` (inclusive), oldest first. */
export function stepsBetween(from: string, to: string, steps: readonly UpgradeStep[] = UPGRADE_STEPS): UpgradeStep[] {
  return steps
    .filter(step => compareVersions(step.version, from) > 0 && compareVersions(step.version, to) <= 0)
    .sort((a, b) => compareVersions(a.version, b.version))
}

/** Files a codemod must never touch: dependencies, generated output, migrations, history. */
export function codemodSkips(path: string): boolean {
  return /(?:^|\/)(?:node_modules|\.nuxt|\.output|\.data|\.knit|dist)\//.test(path)
    || /(?:^|\/)server\/database\/migrations\//.test(path)
    || /(?:^|\/)(?:pnpm-lock\.yaml|CHANGELOG\.md)$/.test(path)
}

/** Runs every codemod of `steps` over `files` (path → text). Returns the changed files and which codemods changed them. */
export function runCodemods(steps: readonly UpgradeStep[], files: ReadonlyMap<string, string>): { changed: Map<string, string>, applied: { title: string, version: string, files: string[] }[] } {
  const current = new Map(files)
  const changed = new Map<string, string>()
  const applied: { title: string, version: string, files: string[] }[] = []
  for (const step of steps) {
    for (const codemod of step.codemods) {
      const touched: string[] = []
      for (const [path, text] of current) {
        if (codemodSkips(path) || !codemod.files(path)) continue
        let next: string
        try {
          next = codemod.apply(text, path)
        }
        catch {
          continue // e.g. a package.json that isn't valid JSON: leave it for the developer
        }
        if (next === text) continue
        current.set(path, next)
        changed.set(path, next)
        touched.push(path)
      }
      if (touched.length) applied.push({ title: codemod.title, version: step.version, files: touched })
    }
  }
  return { changed, applied }
}

/**
 * Template files Knit owns in a project: replaced by the new version's copy. Files that are
 * usually edited (AGENTS.md, CI, Docker, ESLint) are only compared, never overwritten.
 */
export const OWNED_TEMPLATE_FILES = /^(?:\.claude\/skills\/.+|llms\.txt|CLAUDE\.md|\.mcp\.json|\.cursor\/mcp\.json|\.vscode\/mcp\.json)$/
export const COMPARED_TEMPLATE_FILES = /^(?:AGENTS\.md|\.github\/workflows\/ci\.yml|eslint\.config\.mjs|renovate\.json|tsconfig\.test\.json|docker\/.+|docker-compose\.yml|apps\/web\/\.env\.example)$/
