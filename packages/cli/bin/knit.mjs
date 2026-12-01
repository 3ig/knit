#!/usr/bin/env node
// The `knit` command (Django's manage.py). Knit projects are TypeScript, and so is the CLI: tsx
// compiles it and every layer file it loads (schemas, admin.ts, commands, tasks) on the fly.
import { register } from 'tsx/esm/api'

register()
await import('../src/index.ts')
