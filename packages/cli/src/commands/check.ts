import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { adminComponentClashes, adminComponentReferences, adminConfigProblems, adminPageProblems, getAdminModels, getAdminPages, getDashboardCards, missingAdminComponents, reservedAdminComponentReferences } from '@knit-framework/core/admin'
import { componentsAdminDirNames, discoverAdminComponents } from '@knit-framework/core/kernel'
import { configureLogger } from '@knit-framework/core/logger'
import { DatabaseLockedError } from '@knit-framework/core/db'
import { loadNuxtConfig } from '@nuxt/kit'
import { defineCommand } from 'citty'
import { dirname, join, relative, resolve } from 'pathe'
import { describeProjectDatabase, loadMergedSchema, schemaProblems } from '../database'
import { columnsOf, getModelMeta, modelOptionProblems, tablesOf } from '@knit-framework/core/models'
import { discoverLayerResources } from '@knit-framework/core/kernel/resources'
import { discoverLayerEndpoints } from '@knit-framework/core/kernel/endpoints'
import { getEndpoints, registerEndpointModules } from '@knit-framework/core/endpoints'
import { getResources, registerResourceModules, resourceDefaultProblems, ruleFor } from '@knit-framework/core/resources'
import { signUpAllowed } from '@knit-framework/core/auth'
import { readMigrationState } from '../dev-bridge'
import { reportConfigProblems, reportSignUp, runDeployChecks } from '../deploy-checks'
import { loadAccountsAppConfig } from '../app-config'
import { importEndpointModules } from '../describe'
import { projectSettings } from '../platform'
import { loadProject } from '../project'
import { createReport, printReport, type Report } from '../report'

export default defineCommand({
  meta: {
    name: 'check',
    description: 'Inspect the project for common problems. --deploy adds production checks.',
  },
  args: {
    deploy: { type: 'boolean', description: 'Also check production settings', default: false },
    json: { type: 'boolean', description: 'Print JSON: { results: [{ level, message, hint?, code?, docs? }], errors, warnings } (exit code unchanged)', default: false },
  },
  async run({ args }) {
    const { results, report } = createReport()
    await runProjectChecks(report, { deploy: args.deploy })
    printReport(results, { json: args.json, success: 'System check identified no issues.' })
  },
})

/** Every project check (`knit check`); `knit doctor` runs them after its machine checks. */
export async function runProjectChecks(report: Report, options: { deploy: boolean, skipNode?: boolean }): Promise<void> {
  if (!options.skipNode) {
    // `knit doctor` checks Node against the installed packages' exact ranges instead.
    const [major] = process.versions.node.split('.').map(Number)
    if ((major ?? 0) >= 22) report('ok', `Node ${process.versions.node}`)
    else report('error', `Node ${process.versions.node} is too old`, 'Install Node 22 or newer (`pnpm manage doctor` checks the exact range).')
  }

  const project = await loadProject()
  report('ok', `App ${relative(project.root, project.appDir)} · layers: ${project.schemas.map(s => s.layer).join(', ')}`)
  report('ok', `Database: ${describeProjectDatabase(project)}`)
  // Layers in the layers folder that the app doesn't extend (e.g. after `startapp --no-install`).
  const extended = new Set(project.layers.map(l => resolve(l.rootDir)))
  const stray = existsSync(project.layersDir)
    ? readdirSync(project.layersDir, { withFileTypes: true })
        .filter(d => d.isDirectory() && existsSync(join(project.layersDir, d.name, 'nuxt.config.ts')))
        .map(d => join(project.layersDir, d.name))
        .filter(dir => !extended.has(resolve(dir)))
    : []
  for (const dir of stray) {
    const rel = relative(project.appDir, dir)
    report('warn', `${relative(project.root, dir)} is not in the app's extends`, `Add '${rel}' to extends in ${relative(project.root, join(project.appDir, 'nuxt.config.ts'))}, or delete the folder.`, 'KNIT_E1109')
  }

  // Names from before 0.4 (see docs/upgrading.md): they are silently ignored now, so say so.
  const legacyEnv = Object.keys(process.env).filter(k => /^NUXT_FRAMEWORK_|^FRAMEWORK_(SUPERUSER|NEW)_PASSWORD$/.test(k))
  if (legacyEnv.length) {
    report('error', `Environment variables with the pre-0.4 name are ignored: ${legacyEnv.join(', ')}`, 'Rename them: NUXT_FRAMEWORK_* → NUXT_KNIT_*, FRAMEWORK_*_PASSWORD → KNIT_*_PASSWORD (docs/upgrading.md).', 'KNIT_E1112')
  }
  try {
    const rootPkg = JSON.parse(readFileSync(join(project.root, 'package.json'), 'utf8')) as Record<string, unknown>
    if ('framework' in rootPkg && !('knit' in rootPkg)) {
      report('error', 'package.json still has a "framework" settings key', 'Rename it to "knit" (docs/upgrading.md).', 'KNIT_E1112')
    }
  }
  catch {
    // No readable root package.json: nothing to check.
  }

  // One Knit version everywhere: the CLI, and @knit-framework/core as the app and each layer resolve it.
  const knitVersions = new Map<string, string[]>()
  const note = (version: string | undefined, who: string): void => {
    if (!version) return
    knitVersions.set(version, [...(knitVersions.get(version) ?? []), who])
  }
  const versionOf = (pkg: string, from: string): string | undefined => {
    try {
      const path = createRequire(join(from, 'package.json')).resolve(`${pkg}/package.json`)
      return (JSON.parse(readFileSync(path, 'utf8')) as { version?: string }).version
    }
    catch {
      return undefined
    }
  }
  note(versionOf('@knit-framework/cli', project.root), '@knit-framework/cli')
  for (const layer of project.layers) {
    if (layer.rootDir.split(/[\\/]/).includes('node_modules')) continue
    note(versionOf('@knit-framework/core', layer.rootDir), `@knit-framework/core in ${relative(project.root, layer.rootDir) || '.'}`)
  }
  // The project's template files (skills, AGENTS.md, CI…) match an older Knit than the one installed.
  const coreVersion = versionOf('@knit-framework/core', project.appDir)
  const template = project.settings.template
  if (template && coreVersion && template.split('.').slice(0, 2).join('.') !== coreVersion.split('.').slice(0, 2).join('.')) {
    report('warn', `The project was set up for Knit ${template}, and ${coreVersion} is installed`, 'Run `pnpm manage upgrade` to apply the codemods and template updates for the versions in between.')
  }
  if (knitVersions.size > 1) {
    report('warn', `Knit versions differ: ${[...knitVersions].map(([v, who]) => `${v} (${who.join(', ')})`).join('; ')}`, 'Run `pnpm up "@knit-framework/*" --latest` so every package uses the same version (docs/upgrading.md).', 'KNIT_E1111')
  }
  else if (knitVersions.size === 1) {
    report('ok', `Knit ${[...knitVersions.keys()][0]}`)
  }

  const problems = await schemaProblems(project)
  if (problems.length) for (const p of problems) report('error', p.message, undefined, p.code)
  else report('ok', `Schema: ${project.schemas.length} layer(s), app labels ${project.schemas.flatMap(s => s.apps).join(', ')}`)

  // Import every admin.ts (registerAdminModel's own warnings are silenced; they're reported here).
  configureLogger({ level: 'error', format: 'pretty' })
  for (const admin of project.admins) await import(pathToFileURL(admin.adminPath).href)
  let adminErrors = 0
  for (const model of getAdminModels()) {
    for (const problem of adminConfigProblems(model.table, model.config)) {
      adminErrors++
      report('error', `Admin "${model.slug}": ${problem}`, undefined, 'KNIT_E1401')
    }
  }
  // Custom pages that a model's URL would collide with.
  for (const problem of adminPageProblems(getAdminPages(), getAdminModels())) {
    adminErrors++
    report('error', problem, undefined, 'KNIT_E1405')
  }
  // Components named by widgets, computed columns, panels and dashboard cards: some layer's app/admin/*.vue must provide each.
  const layerLikes = project.layers.map(l => ({ cwd: l.rootDir, config: { rootDir: l.rootDir }, meta: { name: l.name } }))
  const components = discoverAdminComponents(layerLikes)
  // The admin's own components (app/components/admin/*, core's among them): an app/admin/ file
  // registered under one of their names would replace it, and a registration naming one of them
  // (`Extension` above all) would not render an extension at all.
  const taken = componentsAdminDirNames(layerLikes)
  for (const problem of adminComponentClashes(components.map(c => ({ name: c.name, path: relative(project.root, c.path) })), taken)) {
    adminErrors++
    report('error', problem, 'Rename the file (and the component name in admin.ts).', 'KNIT_E1406')
  }
  const references = adminComponentReferences(getAdminModels(), getDashboardCards())
  for (const problem of reservedAdminComponentReferences(references, taken)) {
    adminErrors++
    report('error', problem, 'Extension components live in a layer\'s app/admin/ folder, under a name of their own.', 'KNIT_E1406')
  }
  // (A reference reported above is not also reported as missing.)
  for (const problem of missingAdminComponents(references, [...components.map(c => c.name), ...taken, 'AdminExtension'])) {
    adminErrors++
    report('error', problem, 'Create the component in the layer\'s app/admin/ folder, or fix the name (without the Admin prefix).', 'KNIT_E1406')
  }
  // Row-level policies (docs/permissions.md): `assignOwner` must name a column of the table.
  for (const table of Object.values(tablesOf(await loadMergedSchema(project)))) {
    for (const problem of modelOptionProblems(table)) {
      if (problem.level === 'error') adminErrors++
      report(problem.level, problem.message, problem.hint, problem.code)
    }
    const owner = getModelMeta(table).policy?.assignOwner
    if (owner && !(owner in columnsOf(table))) {
      adminErrors++
      report('error', `The policy of ${getModelMeta(table).verboseName} assigns the owner to "${owner}", which is not a column of the table`, `Use one of: ${Object.keys(columnsOf(table)).join(', ')}.`, 'KNIT_E1401')
    }
  }
  if (!adminErrors) {
    report(
      project.admins.length ? 'ok' : 'warn',
      `Admin registrations: ${project.admins.map(a => a.layer).join(', ') || 'none'} (${getAdminModels().length} models, ${getAdminPages().length} pages, ${getDashboardCards().length} dashboard cards, ${components.length} components)`,
      project.admins.length ? undefined : 'Add an admin.ts with registerAdminModel() to a layer.',
    )
  }

  // Resources: what each leaves to the defaults. Reads are public unless a rule says otherwise, and
  // every column is exposed unless `fields` or `exclude` says otherwise; both are worth writing down.
  const resourceModules: Record<string, Record<string, unknown>> = {}
  for (const file of discoverLayerResources(layerLikes)) {
    try {
      resourceModules[file.id] = await import(pathToFileURL(resolve(file.path)).href) as Record<string, unknown>
    }
    catch (error) {
      report('error', `Could not import ${relative(project.root, file.path)}: ${(error instanceof Error ? error.message : String(error)).split('\n')[0]}`)
    }
  }
  registerResourceModules(resourceModules)
  let resourceWarnings = 0
  for (const resource of getResources()) {
    for (const problem of resourceDefaultProblems(resource)) {
      resourceWarnings++
      report('warn', problem.message, problem.hint)
    }
  }
  if (getResources().length && !resourceWarnings) report('ok', `Resources: ${getResources().length}, each says who may read it and which fields it shows`)

  const appVue = join(project.appDir, 'app', 'app.vue')
  if (existsSync(appVue) && !readFileSync(appVue, 'utf8').includes('NuxtLayout')) {
    report('error', 'app/app.vue does not render <NuxtLayout>', 'Wrap it: <UApp><NuxtLayout><NuxtPage /></NuxtLayout></UApp>', 'KNIT_E1110')
  }
  else {
    report('ok', 'app.vue renders layouts')
  }

  // Settings: every value checked against the schema (core shared/config-schema.ts), as the
  // server does at startup. --deploy applies the production rules and policy checks on top.
  const nuxtOptions = await loadNuxtConfig({ cwd: project.appDir })
  const runtimeConfig = nuxtOptions.runtimeConfig as unknown as Record<string, unknown>
  const settings = projectSettings(runtimeConfig, { production: options.deploy })
  // With --deploy, the secret gets a fuller report (length, the dev default) from runDeployChecks.
  reportConfigProblems(settings.problems.filter(p => !options.deploy || p.env !== 'NUXT_BETTER_AUTH_SECRET'), report, { production: options.deploy })
  if (!settings.problems.some(p => p.level === 'error')) report('ok', 'Settings are valid')
  if (options.deploy) {
    // The secret is reported on (length, not the dev default) by the deploy checks.
    runDeployChecks(settings.config, report)
    const appConfig = await loadAccountsAppConfig(project.layers, project.root, project.appDir)
    for (const problem of appConfig.problems) report('warn', `Could not read ${problem}`)
    reportSignUp({
      enabled: appConfig.accounts.enabled ?? true,
      allowSignup: signUpAllowed({ ...appConfig.accounts, enabled: true }),
      file: appConfig.file,
      signedInUses: await signedInUses(project.layers, project.root),
    }, report)
  }
  else if (settings.config.betterAuth.secret) {
    report('ok', 'NUXT_BETTER_AUTH_SECRET is set')
  }
  else {
    report('warn', 'NUXT_BETTER_AUTH_SECRET is not set', 'Fine for development; required in production (see apps/web/.env.example).')
  }

  try {
    const { result, via } = await readMigrationState(project)
    const { migrations } = result
    const pending = migrations.filter(m => !m.applied).length
    const suffix = via === 'dev server' ? ' (via the dev server)' : ''
    if (!migrations.length) report('warn', 'No migrations yet', 'Run `pnpm manage makemigrations`.')
    else if (pending) report('warn', `${pending} pending migration(s)${suffix}`, 'Run `pnpm manage migrate` (it works while `pnpm dev` runs).')
    else report('ok', `Migrations up to date (${migrations.length})${suffix}`)

    if (result.hasAdminUser === true) report('ok', 'An admin user exists')
    else if (result.hasAdminUser === false) report('warn', 'No admin user yet', 'Open /admin in `pnpm dev` to create one, or run `pnpm manage createsuperuser`.')
  }
  catch (error) {
    if (error instanceof DatabaseLockedError) {
      report('warn', 'Database checks skipped: another process is using the database', 'Stop it (or start `pnpm dev`, which `manage` can talk to) to run them.', 'KNIT_E1201')
    }
    else {
      // Drizzle wraps the driver's error ("Failed query: …"); the innermost message says what happened.
      let root: unknown = error
      while (root instanceof Error && root.cause) root = root.cause
      const reason = root instanceof Error ? (root.message || (root as NodeJS.ErrnoException).code || root.name) : String(root)
      report('error', `Database checks failed: ${reason}`, 'Is the database running and DATABASE_URL right? `pnpm manage doctor` tests the connection.')
    }
  }
}

/** A rule a signed-in user without staff rights may pass: `'authenticated'`, or a function (it may). */
function openToSignedIn(rule: unknown): boolean {
  if (rule === 'authenticated' || typeof rule === 'function') return true
  return Array.isArray(rule) && rule.some(openToSignedIn)
}

/**
 * What a signed-in user without staff rights can use: resource actions and endpoints whose rule
 * lets them in, and pages of the project's own layers that use the `auth` middleware.
 * Resources must already be registered (the resource check above does it).
 */
async function signedInUses(layers: readonly { name: string, rootDir: string }[], root: string): Promise<string[]> {
  const uses: string[] = []
  for (const resource of getResources()) {
    const actions = (['list', 'retrieve', 'create', 'update', 'delete'] as const).filter(action => openToSignedIn(ruleFor({ resource }, action)))
    if (actions.length) uses.push(`resource ${resource.slug} (${actions.join(', ')})`)
  }
  const layerLikes = layers.map(l => ({ cwd: l.rootDir, config: { rootDir: l.rootDir }, meta: { name: l.name } }))
  registerEndpointModules(await importEndpointModules(discoverLayerEndpoints(layerLikes), [], root))
  for (const endpoint of getEndpoints()) {
    if (openToSignedIn(endpoint.definition.options.permission)) uses.push(`${endpoint.method} ${endpoint.path}`)
  }
  // Knit's own account pages (profile, security) don't count: every site has them.
  const core = resolve(dirname(createRequire(import.meta.url).resolve('@knit-framework/core/package.json')))
  for (const layer of layers) {
    if (resolve(layer.rootDir) === core || layer.rootDir.split(/[\\/]/).includes('node_modules')) continue
    const pages = join(layer.rootDir, 'app', 'pages')
    if (!existsSync(pages)) continue
    for (const file of readdirSync(pages, { recursive: true }) as string[]) {
      if (!file.endsWith('.vue')) continue
      const text = readFileSync(join(pages, file), 'utf8')
      if (/middleware:\s*(?:'auth'|"auth"|\[[^\]]*['"]auth['"])/.test(text)) uses.push(`page ${relative(root, join(pages, file))}`)
    }
  }
  return uses
}
