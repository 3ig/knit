import { existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import type { SeedFunction } from '@knit-framework/core/commands'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { join, relative } from 'pathe'
import { closeProjectDatabase, openProjectDatabase } from '../database'
import { loadProject } from '../project'
import { withStdoutOnStderr } from './migrate'
import { knitError } from '@knit-framework/core/errors'

export const SEED_RELATIVE_PATH = 'server/database/seed.ts'

export default defineCommand({
  meta: {
    name: 'seed',
    description: 'Run each layer\'s server/database/seed.ts (default export `(ctx) => Promise<void>`), in layer order.',
  },
  args: {
    layers: { type: 'positional', description: 'Only seed these layers (default: all)', required: false },
    json: { type: 'boolean', description: 'Print JSON: { seeded: [<layer>, …] } (what the seeds print goes to stderr)', default: false },
  },
  async run({ args }) {
    const project = await loadProject()
    const only = new Set(args._.map(String))
    for (const name of only) {
      if (!project.layers.some(l => l.name === name)) {
        throw knitError('KNIT_E2005', `Unknown layer "${name}". Layers: ${project.layers.map(l => l.name).join(', ')}.`)
      }
    }
    const seeds = project.layers
      .filter(l => !only.size || only.has(l.name))
      .map(layer => ({ layer, path: join(layer.rootDir, SEED_RELATIVE_PATH) }))
      .filter(s => existsSync(s.path))
    if (!seeds.length) {
      if (args.json) console.log(JSON.stringify({ seeded: [] }, null, 2))
      else consola.info(`No seed files found (looked for <layer>/${SEED_RELATIVE_PATH}).`)
      return
    }

    const seedAll = async (): Promise<string[]> => {
      const seeded: string[] = []
      const { db, schema } = await openProjectDatabase(project)
      try {
        for (const { layer, path } of seeds) {
          const module = await import(pathToFileURL(path).href) as { default?: unknown }
          if (typeof module.default !== 'function') {
            throw knitError('KNIT_E2007', `${relative(project.root, path)} must default-export a function (use defineSeed from @knit-framework/core/commands).`)
          }
          consola.start(`Seeding ${layer.name}…`)
          await (module.default as SeedFunction)({ db, schema, project, layer })
          consola.success(`Seeded ${layer.name}`)
          seeded.push(layer.name)
        }
      }
      finally {
        await closeProjectDatabase(db)
      }
      return seeded
    }
    if (!args.json) {
      await seedAll()
      return
    }
    const seeded = await withStdoutOnStderr(seedAll)
    console.log(JSON.stringify({ seeded }, null, 2))
  },
})
