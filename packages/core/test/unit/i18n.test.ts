import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'pathe'
import { describe, expect, it } from 'vitest'

const LOCALES_DIR = fileURLToPath(new URL('../../i18n/locales', import.meta.url))

type Messages = { [key: string]: string | Messages }

function load(file: string): Messages {
  return JSON.parse(readFileSync(join(LOCALES_DIR, file), 'utf8')) as Messages
}

/** `{ a: { b: 'x' } }` → `{ 'a.b': 'x' }`. */
function flatten(messages: Messages, prefix = ''): Map<string, string> {
  const out = new Map<string, string>()
  for (const [key, value] of Object.entries(messages)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'string') out.set(path, value)
    else for (const [k, v] of flatten(value, path)) out.set(k, v)
  }
  return out
}

/** Named placeholders, ignoring literal interpolations like `{'@'}`. */
function placeholders(message: string): Set<string> {
  return new Set([...message.matchAll(/\{\s*([A-Za-z_]\w*)\s*\}/g)].map(m => m[1]!))
}

const files = readdirSync(LOCALES_DIR).filter(f => f.endsWith('.json')).sort()
const en = flatten(load('en.json'))

describe('core locale files', () => {
  it('ship English, German and Spanish', () => {
    expect(files).toEqual(['de.json', 'en.json', 'es.json'])
  })

  for (const file of files.filter(f => f !== 'en.json')) {
    describe(file, () => {
      const messages = flatten(load(file))

      it('has exactly the same keys as en.json', () => {
        const missing = [...en.keys()].filter(k => !messages.has(k))
        const extra = [...messages.keys()].filter(k => !en.has(k))
        expect({ missing, extra }).toEqual({ missing: [], extra: [] })
      })

      it('uses only placeholders the English message provides', () => {
        // `{model}` and `{modelLower}` (etc.) are interchangeable: languages differ in noun casing.
        const casing = (name: string): string => name.replace(/Lower$/, '')
        const wrong: string[] = []
        for (const [key, message] of messages) {
          const allowed = new Set([...placeholders(en.get(key) ?? '')].map(casing))
          for (const name of placeholders(message)) {
            if (!allowed.has(casing(name))) wrong.push(`${key}: {${name}}`)
          }
        }
        expect(wrong).toEqual([])
      })
    })
  }

  it('escapes vue-i18n special characters', () => {
    // A bare `@` starts a linked message and `|` separates plural forms; literal ones need `{'@'}`.
    const bad: string[] = []
    for (const file of files) {
      for (const [key, message] of flatten(load(file))) {
        if (/@/.test(message.replace(/\{'@'\}/g, ''))) bad.push(`${file} ${key}`)
        if ((message.match(/\{/g) ?? []).length !== (message.match(/\}/g) ?? []).length) bad.push(`${file} ${key}`)
      }
    }
    expect(bad).toEqual([])
  })
})

describe('every locale file compiles with vue-i18n', async () => {
  // Core and every layer: one broken message (e.g. a literal `{ … }`, which vue-i18n reads as a
  // placeholder) breaks the whole language at runtime.
  const { baseCompile } = await import('@intlify/message-compiler')
  const root = fileURLToPath(new URL('../../../..', import.meta.url))
  const dirs = [
    LOCALES_DIR,
    ...readdirSync(join(root, 'layers')).map(layer => join(root, 'layers', layer, 'i18n/locales')),
  ].filter((dir) => {
    try { return readdirSync(dir).length > 0 }
    catch { return false }
  })

  for (const dir of dirs) {
    for (const file of readdirSync(dir).filter(f => f.endsWith('.json'))) {
      it(`${dir.slice(root.length)}/${file}`, () => {
        const messages = flatten(JSON.parse(readFileSync(join(dir, file), 'utf8')) as Messages)
        const broken: string[] = []
        for (const [key, message] of messages) {
          baseCompile(message, { onError: error => broken.push(`${key}: ${error.message}`) })
        }
        expect(broken).toEqual([])
      })
    }
  }
})
