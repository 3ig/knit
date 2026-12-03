/**
 * Knit owns the auth tables' Drizzle schema (and their migrations), while BetterAuth and its
 * plugins decide which tables and fields they read and write. This compares the two, so a
 * BetterAuth update that adds a table or field fails here instead of at a user's sign-in.
 */
import { getSchema } from 'better-auth/db'
import { getTableColumns } from 'drizzle-orm'
import type { PgTable } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'
import { createAuth } from '../../server/lib/auth'
import { account, invitation, member, organization, passkey, session, twoFactor, user, verification } from '../../server/database/schema'
import { createDatabase, closeDatabase } from '../../server/lib/db'

/** The tables handed to BetterAuth's Drizzle adapter in `createAuth`, by BetterAuth's model name. */
const tables: Record<string, PgTable> = { user, session, account, verification, twoFactor, passkey, organization, member, invitation }

/** BetterAuth field types and the Drizzle column data types that can hold them. */
const HOLDS: Record<string, string[]> = {
  string: ['string'],
  number: ['number', 'bigint'],
  boolean: ['boolean'],
  date: ['date'],
  json: ['json', 'string'],
}

describe('auth tables match what BetterAuth expects', () => {
  it('has every table and field BetterAuth and its plugins use, with a fitting type', async () => {
    const db = createDatabase({ dataDir: 'memory://', schema: {} })
    try {
      const auth = createAuth({ db, secret: 'x'.repeat(32) })
      const expected = getSchema(auth.options)
      // Not vacuous: the core tables and the plugins' tables are all described.
      expect(Object.keys(expected).sort()).toEqual(Object.keys(tables).sort())
      expect(Object.keys(expected.user!.fields)).toEqual(expect.arrayContaining(['email', 'role', 'banned', 'twoFactorEnabled']))
      const problems: string[] = []
      for (const [model, definition] of Object.entries(expected)) {
        const table = tables[model]
        if (!table) {
          problems.push(`table "${model}" is missing from core's schema`)
          continue
        }
        const columns = getTableColumns(table)
        for (const [field, attributes] of Object.entries(definition.fields)) {
          const column = columns[field]
          if (!column) {
            problems.push(`${model}.${field} (${String(attributes.type)}) is missing`)
            continue
          }
          const type = Array.isArray(attributes.type) ? 'string' : String(attributes.type).replace(/\[\]$/, '')
          const fits = HOLDS[type]
          if (fits && !fits.includes(column.dataType)) problems.push(`${model}.${field} is ${column.dataType}, BetterAuth expects ${type}`)
          // A field BetterAuth may leave out must not be NOT NULL without a default.
          if (attributes.required === false && column.notNull && !column.hasDefault) problems.push(`${model}.${field} is NOT NULL without a default, but BetterAuth may omit it`)
        }
      }
      expect(problems).toEqual([])
      // Every table Knit hands to the adapter is one BetterAuth knows.
      expect(Object.keys(tables).filter(model => !(model in expected))).toEqual([])
    }
    finally {
      await closeDatabase(db)
    }
  })
})
