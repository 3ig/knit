import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { dirname, join, relative } from 'pathe'
import {
  checkComposeServices,
  checkDevServer,
  checkEnvFiles,
  checkGeneratedTypes,
  checkGitMigrations,
  checkInstall,
  checkNode,
  checkPgliteFiles,
  checkPnpm,
  checkPort,
  checkPostgres,
  checkSingleDrizzle,
  installedPnpm,
  nodeRangeOf,
  packageJsonPath,
} from '../doctor-checks'
import { resolveProject } from '../project'
import { createReport, printReport } from '../report'
import { runProjectChecks } from './check'

export default defineCommand({
  meta: {
    name: 'doctor',
    description: 'Check the machine and the project: Node and pnpm, installed packages, generated types, env files, the database, ports, then everything `check` does. Paste its output into an issue.',
  },
  args: {
    json: { type: 'boolean', description: 'Print JSON: { results: [{ level, message, hint?, code?, docs? }], errors, warnings }', default: false },
  },
  async run({ args }) {
    const { results, report } = createReport()
    // The machine first: if Node or the install is broken, the project checks below may not even load.
    const project = resolveProject()
    const rootPkg = JSON.parse(readFileSync(join(project.root, 'package.json'), 'utf8')) as { packageManager?: string }
    checkNode(report, [
      { name: '@knit-framework/core', range: nodeRangeOf('@knit-framework/core', project.appDir) },
      { name: 'nuxt', range: nodeRangeOf('nuxt', project.appDir) },
    ])
    checkPnpm(report, rootPkg.packageManager, installedPnpm(project.root))
    checkInstall(report, project.root)

    const layerDirs = localLayerDirs(project.layersDir)
    const core = packageJsonPath('@knit-framework/core', project.appDir)
    checkSingleDrizzle(report, [
      ...(core ? [{ name: '@knit-framework/core', dir: dirname(core) }] : []),
      ...layerDirs.map(dir => ({ name: relative(project.root, dir), dir })),
    ])
    checkGeneratedTypes(report, project.root, project.appDir, [project.appDir, ...layerDirs])
    checkEnvFiles(report, project.root, project.appDir)

    const devServer = project.databaseUrl ? undefined : checkPgliteFiles(report, project.root, project.dataDir)
    if (devServer) await checkDevServer(report, devServer)
    if (project.databaseUrl) await checkPostgres(report, project.databaseUrl)
    checkComposeServices(report, project.root)
    await checkPort(report, Number(process.env.PORT) || 3000, devServer)
    checkGitMigrations(report, project.root, project.migrationsDir)

    try {
      await runProjectChecks(report, { deploy: false, skipNode: true })
    }
    catch (error) {
      // A project that doesn't load is exactly what doctor is for: report it instead of stopping.
      report('error', `The project checks could not run: ${error instanceof Error ? error.message : String(error)}`)
    }
    if (!args.json) consola.info(`Knit doctor · ${relative(process.cwd(), project.root) || '.'}`)
    printReport(results, { json: args.json, success: 'No problems found.' })
  },
})

/** Local layer folders (`layers/*` with a nuxt.config.ts). */
function localLayerDirs(layersDir: string): string[] {
  try {
    return readdirSync(layersDir, { withFileTypes: true })
      .filter(d => d.isDirectory() && existsSync(join(layersDir, d.name, 'nuxt.config.ts')))
      .map(d => join(layersDir, d.name))
  }
  catch {
    return []
  }
}
