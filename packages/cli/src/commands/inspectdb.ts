import { existsSync } from 'node:fs'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { join, relative, resolve } from 'pathe'
import { describeProjectDatabase } from '../database'
import { runDrizzleKit } from '../drizzle'
import { assertDatabaseFree } from '../lock'
import { loadProject } from '../project'
import { knitError } from '@knit-framework/core/errors'

export default defineCommand({
  meta: {
    name: 'inspectdb',
    description: 'Introspect the database into Drizzle tables in a layer (drizzle-kit pull).',
  },
  args: {
    layer: { type: 'positional', description: 'Target layer name (e.g. `example-blog`)', required: true },
    out: {
      type: 'string',
      // A dot-folder: TypeScript globs and Nuxt's scanners skip it, so generated code that
      // doesn't compile (drizzle-kit has quirks) can't break `pnpm typecheck` or the build.
      description: 'Output folder, relative to the layer',
      default: '.inspectdb',
    },
  },
  async run({ args }) {
    const project = await loadProject()
    const layer = project.layers.find(l => l.name === args.layer)
      ?? project.layers.find(l => l.rootDir === resolve(project.layersDir, args.layer))
    if (!layer) throw knitError('KNIT_E2005', `Unknown layer "${args.layer}". Layers: ${project.layers.map(l => l.name).join(', ')}.`)

    const out = resolve(layer.rootDir, args.out)
    if (out === join(layer.rootDir, 'server/database')) {
      throw knitError('KNIT_E1212', 'Refusing to write into server/database (it would overwrite schema.ts). Pick a sub-folder.')
    }
    assertDatabaseFree(project)
    consola.info(`Introspecting ${describeProjectDatabase(project)} → ${relative(project.root, out)}`)

    const code = await runDrizzleKit(project, ['pull'], { out, fileName: 'drizzle.inspectdb.config.ts' })
    if (code !== 0) throw knitError('KNIT_E1207', `drizzle-kit pull exited with code ${code}`)

    const schemaFile = join(out, 'schema.ts')
    if (existsSync(schemaFile)) {
      consola.success(`Wrote ${relative(project.root, schemaFile)}.`)
      consola.info('Review it (drizzle-kit output may need fixes), move the tables you want into the layer\'s server/database/schema.ts, then delete the folder.')
    }
  },
})
