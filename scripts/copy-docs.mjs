// Copies the guides (docs/*.md) into the package being packed, so `knit mcp`'s `knit_docs` tool
// works in projects that install @knit-framework/core from npm. Run as a `prepack` script from packages/core.
import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const source = new URL('../docs/', import.meta.url).pathname
const target = join(process.cwd(), 'docs')
rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })
for (const file of readdirSync(source).filter(f => f.endsWith('.md'))) cpSync(join(source, file), join(target, file))
console.log(`Copied ${readdirSync(target).length} guides into ${target}`)
