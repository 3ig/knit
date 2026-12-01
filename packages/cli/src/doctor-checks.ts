/**
 * `knit doctor`'s probes: the machine and the environment around a project (Node and pnpm,
 * installed packages, generated types, env files, the database, ports, git). Each probe takes what
 * it needs and reports through `Report`, so the unit tests can drive them with fixtures.
 * `knit check` stays the fast, deterministic project lint; these may be slow or depend on the machine.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { unknownEnvProblems } from '@knit-framework/core/config'
import { devBridgeFile, type DevBridgeInfo } from '@knit-framework/core/dev-bridge'
import { dirname, join, relative } from 'pathe'
import type { Report } from './report'

// --- Versions -----------------------------------------------------------------------------------

type Version = [number, number, number]

export function parseVersion(text: string): Version | undefined {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(text)
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : undefined
}

function compare(a: Version, b: Version): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
}

/**
 * Whether `version` satisfies an `engines` range. Understands what Node packages use in practice:
 * `>=22`, `>=22.12.0`, `^22.22.3`, `22.x`, and `||` between them. Returns `undefined` for anything else.
 */
export function satisfies(version: string, range: string): boolean | undefined {
  const v = parseVersion(version)
  if (!v) return undefined
  const results = range.split('||').map((part) => {
    const text = part.trim()
    const full = (raw: string): Version | undefined => {
      const [major, minor = '0', patch = '0'] = raw.split('.')
      const numbers = [major, minor, patch].map(Number)
      return numbers.every(Number.isInteger) ? numbers as Version : undefined
    }
    let match: RegExpExecArray | null
    if ((match = /^>=\s*([\d.]+)$/.exec(text))) {
      const min = full(match[1]!)
      return min ? compare(v, min) >= 0 : undefined
    }
    if ((match = /^\^\s*([\d.]+)$/.exec(text))) {
      const min = full(match[1]!)
      return min ? v[0] === min[0] && compare(v, min) >= 0 : undefined
    }
    if ((match = /^(\d+)\.x(?:\.x)?$/.exec(text))) return v[0] === Number(match[1])
    return undefined
  })
  if (results.includes(true)) return true
  return results.includes(undefined) ? undefined : false
}

/** A package's `engines.node`, resolved from `from`, or `undefined`. */
export function nodeRangeOf(pkg: string, from: string): string | undefined {
  try {
    const file = packageJsonPath(pkg, from)
    return file ? (JSON.parse(readFileSync(file, 'utf8')) as { engines?: { node?: string } }).engines?.node : undefined
  }
  catch {
    return undefined
  }
}

/** The `package.json` of `pkg` as resolved from `from` (works for packages that don't export it). */
export function packageJsonPath(pkg: string, from: string): string | undefined {
  const require = createRequire(join(from, 'package.json'))
  try {
    return require.resolve(`${pkg}/package.json`)
  }
  catch {
    try {
      // Walk up from the entry point to the folder named after the package.
      let dir = dirname(require.resolve(pkg))
      while (dir !== dirname(dir)) {
        if (existsSync(join(dir, 'package.json')) && (JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { name?: string }).name === pkg) return join(dir, 'package.json')
        dir = dirname(dir)
      }
    }
    catch { /* not installed */ }
    return undefined
  }
}

/** Node against Knit's and Nuxt's `engines` ranges. */
export function checkNode(report: Report, ranges: { name: string, range: string | undefined }[], version = process.versions.node): void {
  const failed = ranges.filter(r => r.range && satisfies(version, r.range) === false)
  if (failed.length) {
    report('error', `Node ${version} is not supported by ${failed.map(r => `${r.name} (${r.range})`).join(' and ')}`, 'Install a Node version in that range, e.g. the current LTS from https://nodejs.org (or `nvm install --lts`).')
  }
  else {
    const known = ranges.filter(r => r.range).map(r => `${r.name} ${r.range}`)
    report('ok', `Node ${version}${known.length ? ` (${known.join(', ')})` : ''}`)
  }
}

/** pnpm against the root `packageManager` field. */
export function checkPnpm(report: Report, packageManager: string | undefined, installed: string | undefined): void {
  if (!installed) {
    report('error', 'pnpm is not installed', 'Run `corepack enable` (it installs the pnpm version the project names), or see https://pnpm.io/installation.')
    return
  }
  const wanted = packageManager?.startsWith('pnpm@') ? packageManager.slice(5) : undefined
  const w = wanted ? parseVersion(wanted) : undefined
  const i = parseVersion(installed)
  if (w && i && w[0] !== i[0]) {
    report('warn', `pnpm ${installed}, but the project uses pnpm ${wanted}`, 'Run `corepack enable` so the version in package.json#packageManager is used.')
  }
  else {
    report('ok', `pnpm ${installed}`)
  }
}

export function installedPnpm(cwd: string): string | undefined {
  const result = spawnSync('pnpm', ['--version'], { cwd, encoding: 'utf8', shell: process.platform === 'win32' })
  return result.status === 0 ? result.stdout.trim() : undefined
}

// --- Installed packages -------------------------------------------------------------------------

function mtime(path: string): number | undefined {
  try {
    return statSync(path).mtimeMs
  }
  catch {
    return undefined
  }
}

/** `node_modules` installed from the current `pnpm-lock.yaml`. */
export function checkInstall(report: Report, root: string): void {
  const lock = mtime(join(root, 'pnpm-lock.yaml'))
  const installed = mtime(join(root, 'node_modules', '.modules.yaml'))
  if (installed === undefined) {
    report('error', 'Dependencies are not installed', 'Run `pnpm install`.')
  }
  else if (lock !== undefined && lock > installed + 1000) {
    report('warn', 'pnpm-lock.yaml changed after the last install', 'Run `pnpm install` so node_modules matches the lockfile.')
  }
  else {
    report('ok', 'Dependencies installed from the current lockfile')
  }
}

/**
 * One copy of `drizzle-orm` for every folder that imports it. Two copies make Drizzle's
 * `is(table, PgTable)` checks fail, so tables from one layer look like plain objects to another.
 */
export function checkSingleDrizzle(report: Report, folders: { name: string, dir: string }[]): void {
  const copies = new Map<string, string[]>()
  for (const { name, dir } of folders) {
    const file = packageJsonPath('drizzle-orm', dir)
    if (!file) continue
    const real = realpathSync(dirname(file))
    copies.set(real, [...(copies.get(real) ?? []), name])
  }
  if (copies.size > 1) {
    report('error', `drizzle-orm is installed ${copies.size} times: ${[...copies.values()].map(who => who.join(', ')).join(' / ')}`, 'Give every package.json the same drizzle-orm version (the one @knit-framework/core uses), then `pnpm install`. Two copies break table checks across layers.')
  }
  else if (copies.size === 1) {
    report('ok', 'One copy of drizzle-orm')
  }
}

// --- Generated types ----------------------------------------------------------------------------

/** The newest modification time among `paths` (folders: their files, recursively, skipping build output). */
export function newest(paths: readonly string[]): { time: number, path: string } | undefined {
  let best: { time: number, path: string } | undefined
  const visit = (path: string, depth: number): void => {
    let stats
    try {
      stats = statSync(path)
    }
    catch {
      return
    }
    if (stats.isDirectory()) {
      if (depth > 6) return
      for (const entry of readdirSync(path)) {
        if (entry === 'node_modules' || entry.startsWith('.')) continue
        visit(join(path, entry), depth + 1)
      }
      return
    }
    if (!best || stats.mtimeMs > best.time) best = { time: stats.mtimeMs, path }
  }
  for (const path of paths) visit(path, 0)
  return best
}

/**
 * `.nuxt/` (the generated types) exists for the app and is newer than the files they are generated
 * from: every layer's nuxt.config.ts, schema, admin.ts, tasks, channels and resources.
 */
export function checkGeneratedTypes(report: Report, root: string, appDir: string, layerDirs: readonly string[]): void {
  // Nuxt rewrites only the files whose content changed, so the newest file in .nuxt is when types were last generated.
  const generated = existsSync(join(appDir, '.nuxt')) ? newest([join(appDir, '.nuxt')])?.time : undefined
  const app = relative(root, appDir) || '.'
  if (generated === undefined) {
    report('warn', `${app}/.nuxt is missing, so editors and \`pnpm typecheck\` have no generated types`, 'Run `pnpm install` (its postinstall runs `nuxt prepare`) or start `pnpm dev` once.')
    return
  }
  const sources = layerDirs.flatMap(dir => [
    join(dir, 'nuxt.config.ts'),
    join(dir, 'admin.ts'),
    join(dir, 'server', 'database', 'schema.ts'),
    join(dir, 'server', 'tasks'),
    join(dir, 'server', 'channels'),
    join(dir, 'server', 'resources'),
  ])
  const latest = newest(sources)
  if (latest && latest.time > generated + 1000) {
    report('warn', `Generated types in ${app}/.nuxt are older than ${relative(root, latest.path)}`, `Start \`pnpm dev\` (it regenerates them), or run \`pnpm exec nuxt prepare\` in ${app}.`)
  }
  else {
    report('ok', `Generated types in ${app}/.nuxt are current`)
  }
}

// --- Environment files ----------------------------------------------------------------------------

/** `KEY=value` lines of a dotenv file (comments and blank lines skipped). */
export function envKeys(text: string): string[] {
  return text.split('\n').flatMap((line) => {
    const match = /^\s*(?:export\s+)?([A-Z_][A-Z0-9_]*)\s*=/i.exec(line)
    return match ? [match[1]!] : []
  })
}

/** The app's `.env`: present, no variables that set nothing; a root `.env` that the app never reads. */
export function checkEnvFiles(report: Report, root: string, appDir: string): void {
  const app = relative(root, appDir) || '.'
  const envFile = join(appDir, '.env')
  if (existsSync(join(root, '.env')) && root !== appDir) {
    report('warn', '.env at the project root is not read', `Knit reads ${app}/.env (next to the app). Move the variables there.`)
  }
  if (!existsSync(envFile)) {
    report('ok', `No ${app}/.env (fine in development; copy ${app}/.env.example to change settings)`)
    return
  }
  const keys = envKeys(readFileSync(envFile, 'utf8'))
  const unknown = unknownEnvProblems(Object.fromEntries(keys.map(key => [key, 'x'])))
  for (const problem of unknown) report('warn', `${app}/.env: ${problem.message}`, undefined, problem.code)
  if (!unknown.length) report('ok', `${app}/.env: ${keys.length} variable(s), all known`)
}

// --- Database -----------------------------------------------------------------------------------

export function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  }
  catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** The embedded database's lock file and the dev bridge file: held by a live process, or left behind. */
export function checkPgliteFiles(report: Report, root: string, dataDir: string, alive: (pid: number) => boolean = processAlive): DevBridgeInfo | undefined {
  const lockFile = `${dataDir}.lock`
  if (existsSync(lockFile)) {
    const pid = Number.parseInt(readFileSync(lockFile, 'utf8'), 10)
    if (Number.isInteger(pid) && alive(pid)) report('ok', `The embedded database is open in process ${pid} (a dev server or a command)`)
    else report('ok', `${relative(root, lockFile)} was left by a process that has exited (Knit takes it over on the next start)`)
  }
  const bridgeFile = devBridgeFile(dataDir)
  if (!existsSync(bridgeFile)) return undefined
  try {
    const info = JSON.parse(readFileSync(bridgeFile, 'utf8')) as DevBridgeInfo
    if (alive(info.pid)) return info
    report('warn', `${relative(root, bridgeFile)} names a dev server that has exited (process ${info.pid})`, 'Harmless; delete the file, or start `pnpm dev` (it rewrites it).', 'KNIT_E2009')
  }
  catch {
    report('warn', `${relative(root, bridgeFile)} can't be read`, 'Delete it; `pnpm dev` writes a new one.', 'KNIT_E2009')
  }
  return undefined
}

/** A running dev server answers at the address in its bridge file. */
export async function checkDevServer(report: Report, info: DevBridgeInfo): Promise<void> {
  try {
    const res = await fetch(new URL('/api/_knit/health', info.url), { signal: AbortSignal.timeout(3000) })
    if (res.ok) report('ok', `Dev server running at ${info.url} (process ${info.pid})`)
    else report('warn', `The dev server at ${info.url} answered ${res.status} on /api/_knit/health`, 'Look at the `pnpm dev` terminal for an error.', 'KNIT_E2009')
  }
  catch (error) {
    report('warn', `The dev server at ${info.url} (process ${info.pid}) didn't answer: ${(error as Error).message}`, 'Restart `pnpm dev`.', 'KNIT_E2009')
  }
}

/** `DATABASE_URL` answers `select version()`. */
export async function checkPostgres(report: Report, url: string): Promise<void> {
  let host = url
  try {
    host = new URL(url).host
  }
  catch { /* the config check reports a malformed URL */ }
  const { default: pg } = await import('pg')
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5000 })
  try {
    await client.connect()
    const { rows } = await client.query<{ version: string }>('select version()')
    const version = /PostgreSQL ([\d.]+)/.exec(rows[0]?.version ?? '')?.[1] ?? 'unknown version'
    report('ok', `Postgres at ${host} answers (PostgreSQL ${version})`)
  }
  catch (error) {
    report('error', `Postgres at ${host} doesn't answer: ${(error as Error).message}`, 'Start it (`pnpm services` starts the one in docker-compose.yml), or fix DATABASE_URL.')
  }
  finally {
    await client.end().catch(() => {})
  }
}

// --- Ports --------------------------------------------------------------------------------------

/** Resolves to true when nothing listens on `port` (on any interface). */
export function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer()
    server.once('error', () => resolve(false))
    server.once('listening', () => server.close(() => resolve(true)))
    server.listen(port)
  })
}

/** The dev server's port is free, or used by this project's own dev server. */
export async function checkPort(report: Report, port: number, devServer: DevBridgeInfo | undefined): Promise<void> {
  if (await portFree(port)) {
    report('ok', `Port ${port} is free for \`pnpm dev\``)
    return
  }
  const ours = devServer && new URL(devServer.url).port === String(port)
  if (ours) report('ok', `Port ${port} is used by this project's dev server`)
  else report('warn', `Port ${port} is in use by another program`, `\`pnpm dev\` will pick another port. To free it, find the program with \`lsof -i :${port}\`, or set PORT.`)
}

// --- Git ----------------------------------------------------------------------------------------

/** Migration files that are not committed: they belong in the same commit as the schema change. */
export function checkGitMigrations(report: Report, root: string, migrationsDir: string): void {
  const result = spawnSync('git', ['status', '--porcelain', '--', migrationsDir], { cwd: root, encoding: 'utf8' })
  if (result.status !== 0) return // not a git repository, or no git
  const files = result.stdout.split('\n').filter(Boolean).map(line => line.slice(3))
  if (files.length) report('warn', `${files.length} migration file(s) not committed: ${files.slice(0, 3).join(', ')}${files.length > 3 ? ', …' : ''}`, 'Commit them together with the schema change, so other machines and deploys get them.')
  else report('ok', 'Migrations are committed')
}

// --- Docker -------------------------------------------------------------------------------------

/** The services in docker-compose.yml, when the project uses it for the database. */
export function checkComposeServices(report: Report, root: string): void {
  if (!existsSync(join(root, 'docker-compose.yml'))) return
  const result = spawnSync('docker', ['compose', 'ps', '--format', 'json'], { cwd: root, encoding: 'utf8' })
  if (result.status !== 0) return // Docker not installed or not running: only matters with DATABASE_URL, checked above
  const services = result.stdout.trim().split('\n').filter(Boolean).flatMap((line) => {
    try {
      const value = JSON.parse(line) as { Service?: string, State?: string } | { Service?: string, State?: string }[]
      return Array.isArray(value) ? value : [value]
    }
    catch {
      return []
    }
  })
  const running = services.filter(s => s.State === 'running').map(s => s.Service)
  if (running.length) report('ok', `Docker services running: ${running.join(', ')}`)
}
