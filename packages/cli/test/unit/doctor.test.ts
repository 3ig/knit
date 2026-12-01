import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  checkEnvFiles,
  checkGeneratedTypes,
  checkNode,
  checkPgliteFiles,
  checkPnpm,
  checkPort,
  envKeys,
  portFree,
  satisfies,
} from '../../src/doctor-checks'
import { createReport } from '../../src/report'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'knit-doctor-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const write = (path: string, text = ''): void => {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, text)
}
const age = (path: string, secondsAgo: number): void => {
  const time = new Date(Date.now() - secondsAgo * 1000)
  utimesSync(path, time, time)
}

describe('engine ranges', () => {
  it('reads the ranges packages use', () => {
    const nuxt = '^22.22.3 || ^24.15.0 || >=26.0.0'
    expect(satisfies('22.22.3', nuxt)).toBe(true)
    expect(satisfies('22.12.0', nuxt)).toBe(false)
    expect(satisfies('23.1.0', nuxt)).toBe(false)
    expect(satisfies('24.15.1', nuxt)).toBe(true)
    expect(satisfies('26.12.1', nuxt)).toBe(true)
    expect(satisfies('22.0.0', '>=22')).toBe(true)
    expect(satisfies('20.18.0', '>=22')).toBe(false)
    expect(satisfies('22.3.0', '22.x')).toBe(true)
    expect(satisfies('22.3.0', '~22.3')).toBeUndefined()
  })

  it('reports the package whose range Node misses', () => {
    const { results, report } = createReport()
    checkNode(report, [{ name: 'nuxt', range: '^22.22.3 || >=26.0.0' }, { name: '@knit-framework/core', range: '>=22' }], '22.12.0')
    expect(results[0]).toMatchObject({ level: 'error' })
    expect(results[0]?.message).toContain('nuxt (^22.22.3 || >=26.0.0)')
    expect(results[0]?.message).not.toContain('@knit-framework/core')
  })
})

describe('pnpm', () => {
  it('compares the major version with packageManager', () => {
    const { results, report } = createReport()
    checkPnpm(report, 'pnpm@12.21.0', '12.3.0')
    checkPnpm(report, 'pnpm@12.21.0', '10.4.1')
    checkPnpm(report, 'pnpm@12.21.0', undefined)
    expect(results.map(r => r.level)).toEqual(['ok', 'warn', 'error'])
  })
})

describe('env files', () => {
  it('reads the keys of a dotenv file', () => {
    expect(envKeys('# comment\nA=1\n  export B = 2\n\nnot a line\nNUXT_KNIT_DATA_DIR=x')).toEqual(['A', 'B', 'NUXT_KNIT_DATA_DIR'])
  })

  it('flags a root .env and variables that set nothing', () => {
    const app = join(dir, 'apps/web')
    write(join(dir, '.env'), 'X=1')
    write(join(app, '.env'), 'NUXT_KNIT_AUTO_MIGRATES=always\nNUXT_KNIT_DATA_DIR=.data/pglite\n')
    const { results, report } = createReport()
    checkEnvFiles(report, dir, app)
    expect(results.map(r => r.level)).toEqual(['warn', 'warn'])
    expect(results[0]?.message).toContain('.env at the project root is not read')
    expect(results[1]).toMatchObject({ code: 'KNIT_E1004' })
    expect(results[1]?.message).toContain('Did you mean NUXT_KNIT_AUTO_MIGRATE?')
  })
})

describe('embedded database files', () => {
  it('tells a live lock from a leftover one, and a stale dev bridge file', () => {
    const dataDir = join(dir, 'apps/web/.data/pglite')
    write(`${dataDir}.lock`, '4242')
    write(`${dataDir}.dev.json`, JSON.stringify({ url: 'http://localhost:3000', token: 't', pid: 4242 }))
    const dead = createReport()
    expect(checkPgliteFiles(dead.report, dir, dataDir, () => false)).toBeUndefined()
    expect(dead.results.map(r => r.level)).toEqual(['ok', 'warn'])
    expect(dead.results[0]?.message).toContain('has exited')
    expect(dead.results[1]).toMatchObject({ code: 'KNIT_E2009' })

    const live = createReport()
    expect(checkPgliteFiles(live.report, dir, dataDir, () => true)).toMatchObject({ pid: 4242 })
    expect(live.results[0]?.message).toContain('open in process 4242')
  })
})

describe('generated types', () => {
  it('warns when a schema is newer than .nuxt, and when .nuxt is missing', () => {
    const app = join(dir, 'apps/web')
    const layer = join(dir, 'layers/blog')
    const missing = createReport()
    checkGeneratedTypes(missing.report, dir, app, [app])
    expect(missing.results[0]?.message).toContain('.nuxt is missing')

    write(join(app, '.nuxt/nuxt.d.ts'))
    age(join(app, '.nuxt/nuxt.d.ts'), 60)
    write(join(layer, 'server/database/schema.ts'))
    const stale = createReport()
    checkGeneratedTypes(stale.report, dir, app, [app, layer])
    expect(stale.results[0]).toMatchObject({ level: 'warn' })
    expect(stale.results[0]?.message).toContain('layers/blog/server/database/schema.ts')

    age(join(layer, 'server/database/schema.ts'), 120)
    const current = createReport()
    checkGeneratedTypes(current.report, dir, app, [app, layer])
    expect(current.results[0]).toMatchObject({ level: 'ok' })
  })
})

describe('ports', () => {
  it('says whether a port is taken by this project\'s dev server', async () => {
    const { createServer } = await import('node:net')
    const server = createServer().listen(0)
    await new Promise(resolve => server.once('listening', resolve))
    const port = (server.address() as { port: number }).port
    try {
      expect(await portFree(port)).toBe(false)
      const ours = createReport()
      await checkPort(ours.report, port, { url: `http://localhost:${port}`, token: 't', pid: 1 })
      expect(ours.results[0]?.message).toContain('this project\'s dev server')
      const theirs = createReport()
      await checkPort(theirs.report, port, undefined)
      expect(theirs.results[0]).toMatchObject({ level: 'warn' })
    }
    finally {
      server.close()
    }
  })
})
