import { mkdirSync, writeFileSync } from 'node:fs'
import { defineCommand } from 'citty'
import { dirname, resolve } from 'pathe'
import { projectOpenApi } from '../describe'

export default defineCommand({
  meta: {
    name: 'openapi',
    description: 'Print the OpenAPI 3.1 document of the project\'s resources (no running server needed).',
  },
  args: {
    output: { type: 'string', alias: 'o', description: 'Write to this file instead of stdout' },
  },
  async run({ args }) {
    const { document, warnings } = await projectOpenApi()
    for (const warning of warnings) console.error(`Warning: ${warning}`)
    const json = `${JSON.stringify(document, null, 2)}\n`
    if (!args.output) {
      process.stdout.write(json)
      return
    }
    const file = resolve(process.cwd(), args.output)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, json)
    console.error(`Wrote ${file} (${Object.keys(document.paths).length} paths).`)
  },
})
