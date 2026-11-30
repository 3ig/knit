import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { describe, expect, it } from 'vitest'
import {
  discoverLayerAdmins,
  discoverLayerSchemas,
  renderAdminBarrel,
  renderSchemaBarrel,
  type LayerLike,
} from '../../kernel/discover'

function makeLayer(root: string, name: string, files: { schema?: boolean, admin?: boolean }): LayerLike {
  const dir = join(root, name)
  mkdirSync(join(dir, 'server/database'), { recursive: true })
  if (files.schema) writeFileSync(join(dir, 'server/database/schema.ts'), 'export const x = 1\n')
  if (files.admin) writeFileSync(join(dir, 'admin.ts'), '\n')
  return { cwd: dir, config: { rootDir: dir, name } }
}

describe('discoverLayerSchemas', () => {
  const root = mkdtempSync(join(tmpdir(), 'knit-discover-'))
  // Nuxt order: [app, ...extends]
  const app = makeLayer(root, 'web', { schema: true })
  const core = makeLayer(root, 'core', { schema: true, admin: true })
  const blog = makeLayer(root, 'blog', { schema: true, admin: true })
  const empty = makeLayer(root, 'empty', {})

  it('orders like INSTALLED_APPS: extends first, the app last, skipping layers without a schema', () => {
    const found = discoverLayerSchemas([app, core, blog, empty])
    expect(found.map(s => s.layer)).toEqual(['core', 'blog', 'web'])
    expect(found[0]!.schemaPath).toBe(join(root, 'core/server/database/schema.ts'))
  })

  it('dedupes layers that resolve to the same schema file', () => {
    expect(discoverLayerSchemas([app, core, core]).map(s => s.layer)).toEqual(['core', 'web'])
  })

  it('finds root-level admin.ts files', () => {
    expect(discoverLayerAdmins([app, core, blog]).map(a => a.layer)).toEqual(['core', 'blog'])
  })
})

describe('generated barrels', () => {
  const schemas = [
    { layer: 'core', identifier: 'layer_0_core', rootDir: '/c', schemaPath: '/c/server/database/schema.ts' },
    { layer: 'example-blog', identifier: 'layer_1_example_blog', rootDir: '/b', schemaPath: '/b/server/database/schema.ts' },
  ]

  it('merges every layer schema and strips the .ts extension', () => {
    const code = renderSchemaBarrel(schemas)
    expect(code).toContain('export * from "/c/server/database/schema"')
    expect(code).toContain('"example-blog": layer_1_example_blog,')
    expect(code).toContain('...layer_1_example_blog,')
  })

  // Regression: `nuxt build` puts the build dir under node_modules/.cache where Nitro
  // does not transpile TypeScript, so barrels must be plain JavaScript.
  it('emits plain JavaScript (no TypeScript-only syntax)', () => {
    for (const code of [renderSchemaBarrel(schemas), renderAdminBarrel([{ layer: 'core', rootDir: '/c', adminPath: '/c/admin.ts' }])]) {
      expect(code).not.toMatch(/\bas const\b|:\s*(string|number)\b|\binterface\b/)
      expect(() => new Function(code.replace(/^\s*(import|export \* from)\s.*$/gm, '').replace(/^export /gm, ''))).not.toThrow()
    }
  })
})
