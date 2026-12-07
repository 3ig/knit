/**
 * Every Knit error code, with the area it belongs to and a one-line title. Each code has a page,
 * docs/errors/<code>.md (what you see, why, how to fix), checked by a unit test.
 *
 * Codes are stable: never renumber or reuse one. Retire a code by leaving it here with
 * `retired: true`; its page stays, saying what replaced it.
 *
 * Numbering, by area: 10xx settings · 11xx project and schema · 12xx database and migrations ·
 * 13xx models · 14xx admin · 15xx resources · 16xx realtime · 17xx tasks · 18xx mail, storage and
 * cache · 19xx auth and permissions · 20xx command line · 21xx create-knit.
 *
 * No imports: the CLI, the server and create-knit's tests read this file.
 */
export interface ErrorCodeInfo {
  area: ErrorArea
  /** What went wrong, in a few words (the page's heading). */
  title: string
  retired?: true
}

export type ErrorArea
  = | 'Settings'
    | 'Project and schema'
    | 'Database and migrations'
    | 'Models'
    | 'Admin'
    | 'Resources'
    | 'Realtime'
    | 'Tasks'
    | 'Mail, storage and cache'
    | 'Auth and permissions'
    | 'Command line'
    | 'create-knit'

export const ERROR_AREAS: readonly ErrorArea[] = [
  'Settings',
  'Project and schema',
  'Database and migrations',
  'Models',
  'Admin',
  'Resources',
  'Realtime',
  'Tasks',
  'Mail, storage and cache',
  'Auth and permissions',
  'Command line',
  'create-knit',
]

/**
 * Every Knit error code with its area and title (the heading of its docs page).
 * @signature const ERROR_CODES: Record<KnitErrorCode, ErrorCodeInfo>
 */
export const ERROR_CODES = {
  // --- Settings ---
  KNIT_E1001: { area: 'Settings', title: 'A setting has a value Knit can\'t use' },
  KNIT_E1002: { area: 'Settings', title: 'A setting needs another one that isn\'t set' },
  KNIT_E1003: { area: 'Settings', title: 'The auth secret is not set in production' },
  KNIT_E1004: { area: 'Settings', title: 'An environment variable sets nothing' },
  KNIT_E1005: { area: 'Settings', title: 'Telemetry is on but OpenTelemetry isn\'t installed' },

  // --- Project and schema ---
  KNIT_E1101: { area: 'Project and schema', title: 'An app label is not valid' },
  KNIT_E1102: { area: 'Project and schema', title: 'Two layers use the same app label' },
  KNIT_E1103: { area: 'Project and schema', title: 'Two layers export the same name from their schema' },
  KNIT_E1104: { area: 'Project and schema', title: 'A table is defined twice' },
  KNIT_E1105: { area: 'Project and schema', title: 'A table name doesn\'t start with its app label' },
  KNIT_E1106: { area: 'Project and schema', title: 'No Knit project found' },
  KNIT_E1107: { area: 'Project and schema', title: 'The configured app folder doesn\'t exist' },
  KNIT_E1108: { area: 'Project and schema', title: 'No layer schemas found' },
  KNIT_E1109: { area: 'Project and schema', title: 'A layer folder is not in the app\'s extends' },
  KNIT_E1110: { area: 'Project and schema', title: 'app.vue doesn\'t render layouts' },
  KNIT_E1111: { area: 'Project and schema', title: 'Knit package versions differ' },
  KNIT_E1112: { area: 'Project and schema', title: 'A name from before Knit 0.4 is still in use' },

  // --- Database and migrations ---
  KNIT_E1201: { area: 'Database and migrations', title: 'The embedded database is in use by another process' },
  KNIT_E1202: { area: 'Database and migrations', title: 'A migration file is missing' },
  KNIT_E1203: { area: 'Database and migrations', title: 'Unknown migration' },
  KNIT_E1204: { area: 'Database and migrations', title: 'Only the newest migration can be removed' },
  KNIT_E1205: { area: 'Database and migrations', title: 'The migration is already applied' },
  KNIT_E1206: { area: 'Database and migrations', title: 'There are no migrations yet' },
  KNIT_E1207: { area: 'Database and migrations', title: 'drizzle-kit failed' },
  KNIT_E1208: { area: 'Database and migrations', title: 'drizzle-kit needs to ask about a rename' },
  KNIT_E1209: { area: 'Database and migrations', title: 'The auth tables don\'t exist yet' },
  KNIT_E1210: { area: 'Database and migrations', title: 'A table doesn\'t exist in the database' },
  KNIT_E1211: { area: 'Database and migrations', title: 'A column doesn\'t exist in the database' },
  KNIT_E1212: { area: 'Database and migrations', title: 'inspectdb would overwrite the schema' },
  KNIT_E1213: { area: 'Database and migrations', title: 'The embedded database can\'t write its files' },

  // --- Models ---
  KNIT_E1301: { area: 'Models', title: 'A table needs a single-column primary key' },
  KNIT_E1302: { area: 'Models', title: 'useModel() has no database' },
  KNIT_E1303: { area: 'Models', title: 'Unknown field in a filter or ordering' },
  KNIT_E1304: { area: 'Models', title: 'A query uses a relation that isn\'t defined' },
  KNIT_E1305: { area: 'Models', title: 'A model option names a missing or unsuitable column' },
  KNIT_E1306: { area: 'Models', title: 'Soft delete isn\'t turned on for this model' },
  KNIT_E1307: { area: 'Models', title: 'Full-text search isn\'t set up for this model' },

  // --- Admin ---
  KNIT_E1401: { area: 'Admin', title: 'An admin option names a column the table doesn\'t have' },
  KNIT_E1402: { area: 'Admin', title: 'A many-to-many target is not registered in the admin' },
  KNIT_E1403: { area: 'Admin', title: 'An admin action name is not valid' },
  KNIT_E1404: { area: 'Admin', title: 'An admin slug is already registered' },
  KNIT_E1405: { area: 'Admin', title: 'An admin page path or dashboard card name is not valid' },
  KNIT_E1406: { area: 'Admin', title: 'An admin component is missing' },

  // --- Resources ---
  KNIT_E1501: { area: 'Resources', title: 'The resource URL prefix is not allowed' },
  KNIT_E1502: { area: 'Resources', title: 'A resource slug is not valid' },
  KNIT_E1503: { area: 'Resources', title: 'A resource slug is already used' },
  KNIT_E1504: { area: 'Resources', title: 'An endpoint has no permission' },
  KNIT_E1505: { area: 'Resources', title: 'An endpoint ran outside the server' },
  KNIT_E1506: { area: 'Resources', title: 'An endpoint returned a result its response schema rejects' },

  // --- Realtime ---
  KNIT_E1601: { area: 'Realtime', title: 'A channel pattern is not valid' },
  KNIT_E1602: { area: 'Realtime', title: 'A channel or event name is not valid' },
  KNIT_E1603: { area: 'Realtime', title: 'A realtime message is too large' },
  KNIT_E1604: { area: 'Realtime', title: 'Publishing after the broker closed' },

  // --- Tasks ---
  KNIT_E1701: { area: 'Tasks', title: 'Tasks are not set up in this process' },
  KNIT_E1702: { area: 'Tasks', title: 'Unknown task' },
  KNIT_E1703: { area: 'Tasks', title: 'A task definition is not valid' },
  KNIT_E1704: { area: 'Tasks', title: 'A task failed' },

  // --- Mail, storage and cache ---
  KNIT_E1801: { area: 'Mail, storage and cache', title: 'No mailer with that name' },
  KNIT_E1802: { area: 'Mail, storage and cache', title: 'An email has no recipient' },
  KNIT_E1803: { area: 'Mail, storage and cache', title: 'A queued email cannot be read' },
  KNIT_E1804: { area: 'Mail, storage and cache', title: 'The storage service refused a request' },
  KNIT_E1805: { area: 'Mail, storage and cache', title: 'A byte range is outside the file' },

  // --- Auth and permissions ---
  KNIT_E1901: { area: 'Auth and permissions', title: 'Not a permission' },
  KNIT_E1902: { area: 'Auth and permissions', title: 'A custom permission codename is not valid' },
  KNIT_E1903: { area: 'Auth and permissions', title: 'Unknown permission' },
  KNIT_E1904: { area: 'Auth and permissions', title: 'A user with that email already exists' },
  KNIT_E1905: { area: 'Auth and permissions', title: 'No user with that email' },
  KNIT_E1906: { area: 'Auth and permissions', title: 'The password was not accepted' },
  KNIT_E1907: { area: 'Auth and permissions', title: 'Signing in from a test failed' },
  KNIT_E1908: { area: 'Auth and permissions', title: 'Staff must set up two-factor authentication' },
  KNIT_E1909: { area: 'Auth and permissions', title: 'This sign-in method is turned off' },
  KNIT_E1910: { area: 'Auth and permissions', title: 'Switching organizations from a test failed' },

  // --- Command line ---
  KNIT_E2001: { area: 'Command line', title: 'A command argument is not valid' },
  KNIT_E2002: { area: 'Command line', title: 'The command needs a terminal to ask' },
  KNIT_E2003: { area: 'Command line', title: 'An environment variable is required with --no-input' },
  KNIT_E2004: { area: 'Command line', title: 'The file already exists' },
  KNIT_E2005: { area: 'Command line', title: 'Unknown app or layer' },
  KNIT_E2006: { area: 'Command line', title: 'The app has no matching model' },
  KNIT_E2007: { area: 'Command line', title: 'A command or seed file has the wrong shape' },
  KNIT_E2008: { area: 'Command line', title: 'A fixture file is not valid' },
  KNIT_E2009: { area: 'Command line', title: 'The dev server didn\'t answer' },
  KNIT_E2010: { area: 'Command line', title: 'pnpm install failed' },
  KNIT_E2011: { area: 'Command line', title: 'No test configuration' },
  KNIT_E2012: { area: 'Command line', title: 'A page needs a resource that doesn\'t exist' },
  KNIT_E2013: { area: 'Command line', title: 'There are uncommitted changes' },
  KNIT_E2014: { area: 'Command line', title: 'The Knit version could not be found' },

  // --- create-knit ---
  KNIT_E2101: { area: 'create-knit', title: 'create-knit got an option it doesn\'t know' },
  KNIT_E2102: { area: 'create-knit', title: 'The project folder is not empty' },
  KNIT_E2103: { area: 'create-knit', title: 'The new project could not be set up' },
} as const satisfies Record<string, ErrorCodeInfo>

/** A Knit error code such as `KNIT_E1203`. */
export type KnitErrorCode = keyof typeof ERROR_CODES

/** Where the error pages live on the documentation site. */
export const ERROR_DOCS_BASE = 'https://3ig.github.io/knit/docs/errors'

/** The page that explains `code`. */
export function errorDocsUrl(code: KnitErrorCode): string {
  return `${ERROR_DOCS_BASE}/${code}`
}

/** True if `value` is a known Knit error code. */
export function isKnitErrorCode(value: unknown): value is KnitErrorCode {
  return typeof value === 'string' && Object.hasOwn(ERROR_CODES, value)
}

// --- Documentation ------------------------------------------------------------------------------

export const ERROR_INDEX_START = '<!-- errors:start (generated from packages/core/shared/error-codes.ts: run `pnpm docs:errors`) -->'
export const ERROR_INDEX_END = '<!-- errors:end -->'

/** The tables of docs/errors/index.md: every code by area, linking its page. */
export function errorIndexMarkdown(): string {
  const codes = Object.entries(ERROR_CODES) as [KnitErrorCode, ErrorCodeInfo][]
  return ERROR_AREAS.flatMap((area) => {
    const rows = codes.filter(([, info]) => info.area === area)
    if (!rows.length) return []
    return [[`## ${area}`, '', '| Code | What went wrong |', '| --- | --- |', ...rows.map(([code, info]) => `| [${code}](${code}.md) | ${info.title}${info.retired ? ' (retired)' : ''} |`)].join('\n')]
  }).join('\n\n')
}

/** `markdown` (docs/errors/index.md) with the generated tables between the markers. */
export function withErrorIndex(markdown: string): string {
  const start = markdown.indexOf(ERROR_INDEX_START)
  const end = markdown.indexOf(ERROR_INDEX_END)
  // internal: docs tooling; the page in this repo always has the markers
  if (start === -1 || end === -1 || end < start) throw new Error('docs/errors/index.md needs the errors:start and errors:end markers.')
  return `${markdown.slice(0, start + ERROR_INDEX_START.length)}\n\n${errorIndexMarkdown()}\n\n${markdown.slice(end)}`
}
