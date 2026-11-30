/** The blog's locale files stay in sync: same page strings everywhere, same model text in de/es. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

type Messages = { [key: string]: string | Messages }
const load = (code: string): Messages =>
  JSON.parse(readFileSync(new URL(`../i18n/locales/${code}.json`, import.meta.url), 'utf8')) as Messages

function keys(messages: Messages, prefix = ''): string[] {
  return Object.entries(messages).flatMap(([k, v]) => (typeof v === 'string' ? [prefix + k] : keys(v, `${prefix}${k}.`))).sort()
}

const en = load('en')
const de = load('de')
const es = load('es')

describe('example-blog locales', () => {
  it('every language has every page string', () => {
    const pageKeys = keys(en.blog as Messages)
    expect(keys(de.blog as Messages)).toEqual(pageKeys)
    expect(keys(es.blog as Messages)).toEqual(pageKeys)
  })

  it('German and Spanish translate the same model text', () => {
    expect(keys(de.knit as Messages)).toEqual(keys(es.knit as Messages))
  })
})
