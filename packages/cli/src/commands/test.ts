import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { defineCommand } from 'citty'
import { dirname, join } from 'pathe'
import { resolveProject } from '../project'
import { knitError } from '@knit-framework/core/errors'

export default defineCommand({
  meta: {
    name: 'test',
    description: 'Run the test suite with Vitest. Extra args go to Vitest.',
  },
  args: {
    unit: { type: 'boolean', description: 'Only fast in-process tests (skip the e2e build)', default: false },
    e2e: { type: 'boolean', description: 'Only end-to-end tests (builds the app)', default: false },
    watch: { type: 'boolean', description: 'Re-run on file changes', default: false },
  },
  async run({ args, rawArgs }) {
    const project = resolveProject()
    if (!existsSync(join(project.root, 'vitest.config.ts'))) {
      throw knitError('KNIT_E2011', 'No vitest.config.ts at the project root. See docs/testing.md.')
    }
    const require = createRequire(join(project.root, 'package.json'))
    const vitestBin = join(dirname(require.resolve('vitest/package.json')), 'vitest.mjs')

    // Forward anything that isn't one of our own flags (file filters, -t, --reporter, …).
    const own = new Set(['--unit', '--e2e', '--watch', '--no-unit', '--no-e2e', '--no-watch'])
    const forwarded = rawArgs.filter(a => !own.has(a))
    const projects = args.unit ? ['--project', 'unit'] : args.e2e ? ['--project', 'e2e'] : []

    const code = await new Promise<number>((resolve, reject) => {
      const child = spawn(process.execPath, [vitestBin, args.watch ? 'watch' : 'run', ...projects, ...forwarded], {
        cwd: project.root,
        stdio: 'inherit',
        env: process.env,
      })
      child.once('error', reject)
      child.once('exit', c => resolve(c ?? 1))
    })
    if (code !== 0) process.exit(code)
  },
})
