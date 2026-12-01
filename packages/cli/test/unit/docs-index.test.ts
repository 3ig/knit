import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'pathe'
import { describe, expect, it } from 'vitest'

/**
 * The two hand-written indexes of the guides, docs/README.md (for people on GitHub) and llms.txt
 * (for agents), must list every top-level guide and every section (a folder with an index.md).
 * Pages inside a section are listed by the section's own index.md instead.
 */
const root = join(import.meta.dirname, '../../../..')
const docs = join(root, 'docs')

function topLevelGuides(): string[] {
  const entries = readdirSync(docs, { withFileTypes: true })
  return [
    ...entries.filter(e => e.isFile() && e.name.endsWith('.md') && e.name !== 'README.md').map(e => e.name),
    ...entries.filter(e => e.isDirectory() && existsSync(join(docs, e.name, 'index.md'))).map(e => `${e.name}/index.md`),
  ].sort()
}

describe('guide indexes', () => {
  const guides = topLevelGuides()

  it('docs/README.md links every guide and section', () => {
    const index = readFileSync(join(docs, 'README.md'), 'utf8')
    expect(guides.filter(file => !index.includes(`](${file})`))).toEqual([])
  })

  it('llms.txt links every guide and section', () => {
    const index = readFileSync(join(root, 'llms.txt'), 'utf8')
    expect(guides.filter(file => !index.includes(`](docs/${file})`))).toEqual([])
  })

  it('each section\'s index.md links every page in it', () => {
    const missing: string[] = []
    for (const section of guides.filter(file => file.endsWith('/index.md')).map(file => file.slice(0, -'/index.md'.length))) {
      const index = readFileSync(join(docs, section, 'index.md'), 'utf8')
      for (const page of readdirSync(join(docs, section)).filter(f => f.endsWith('.md') && f !== 'index.md' && f !== 'README.md')) {
        if (!index.includes(`](${page}`)) missing.push(`${section}/${page}`)
      }
    }
    expect(missing).toEqual([])
  })
})
