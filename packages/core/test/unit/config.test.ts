import { readFileSync } from 'node:fs'
import { join } from 'pathe'
import { describe, expect, it } from 'vitest'
import { closestSetting, envName, parseKnitConfig, runtimeConfigDefaults, SETTINGS, unknownEnvProblems, withSettingsTables } from '../../shared/config-schema'

const repo = join(import.meta.dirname, '../../../..')

/** `runtimeConfigDefaults()` with some keys replaced, the way Nuxt hands it to the server. */
function withOverrides(overrides: Record<string, unknown>): ReturnType<typeof runtimeConfigDefaults> {
  const config = runtimeConfigDefaults() as unknown as Record<string, unknown>
  for (const [path, value] of Object.entries(overrides)) {
    const keys = path.split('.')
    let node = config
    for (const key of keys.slice(0, -1)) node = node[key] as Record<string, unknown>
    node[keys.at(-1)!] = value
  }
  return config as unknown as ReturnType<typeof runtimeConfigDefaults>
}

const dev = { production: false }
const errors = (source: unknown, options: Parameters<typeof parseKnitConfig>[1] = dev) =>
  parseKnitConfig(source, options).problems.filter(p => p.level === 'error')

describe('config schema', () => {
  it('accepts the defaults', () => {
    const { config, problems } = parseKnitConfig(runtimeConfigDefaults(), dev)
    expect(problems).toEqual([])
    expect(config.knit.autoMigrate).toBe('dev')
    expect(config.knit.storage.allowedTypes).toContain('image/png')
    expect(config.knit.security.trustedOrigins).toEqual([])
    expect(config.knit.tasks.pollInterval).toBe(1000)
  })

  it('maps paths to Nuxt\'s environment variable names', () => {
    expect(envName('knit.autoMigrate')).toBe('NUXT_KNIT_AUTO_MIGRATE')
    expect(envName('knit.storage.s3.accessKeyId')).toBe('NUXT_KNIT_STORAGE_S3_ACCESS_KEY_ID')
    expect(envName('betterAuth.requireEmailVerification')).toBe('NUXT_BETTER_AUTH_REQUIRE_EMAIL_VERIFICATION')
    expect(envName('mail.url')).toBe('NUXT_MAIL_URL')
  })

  it('declares a runtimeConfig key for every setting', () => {
    const defaults = runtimeConfigDefaults()
    for (const s of SETTINGS.filter(s => !s.path.startsWith('env:'))) {
      const value = s.path.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], defaults)
      expect(value, s.path).toBe(s.default)
    }
  })

  it('rejects `true` for a dev/always/never setting instead of reading it as "never"', () => {
    const [problem] = errors(withOverrides({ 'knit.autoMigrate': true }))
    expect(problem?.env).toBe('NUXT_KNIT_AUTO_MIGRATE')
    expect(problem?.message).toMatch(/write always/)
    expect(problem?.message).toMatch(/Example: NUXT_KNIT_AUTO_MIGRATE=always/)
  })

  it('rejects a non-numeric upload limit instead of removing the limit', () => {
    const [problem] = errors(withOverrides({ 'knit.storage.maxSize': '10MB' }))
    expect(problem?.env).toBe('NUXT_KNIT_STORAGE_MAX_SIZE')
    expect(problem?.message).toMatch(/whole number/)
    // The rest of the config still works with the default.
    expect(parseKnitConfig(withOverrides({ 'knit.storage.maxSize': '10MB' }), dev).config.knit.storage.maxSize).toBe(10 * 1024 * 1024)
  })

  it('rejects an invalid cache TTL instead of keeping entries forever', () => {
    expect(errors(withOverrides({ 'knit.cache.ttl': 'five minutes' }))[0]?.env).toBe('NUXT_KNIT_CACHE_TTL')
  })

  it('rejects a boolean it cannot read instead of treating it as true', () => {
    expect(errors(withOverrides({ 'knit.security.csrf': 'disabled' }))[0]?.env).toBe('NUXT_KNIT_SECURITY_CSRF')
    expect(parseKnitConfig(withOverrides({ 'knit.security.csrf': 'off' }), dev).config.knit.security.csrf).toBe(false)
  })

  it('reads raw strings from the environment the way Nuxt\'s coerced values are read', () => {
    const { config, problems } = parseKnitConfig(withOverrides({
      'knit.tasks.pollInterval': '250',
      'knit.security.hstsPreload': 'true',
      'knit.realtime.backend': 'PG',
      'knit.security.frameOptions': 'sameorigin',
      'knit.security.trustedOrigins': 'https://a.example.com, https://b.example.com',
    }), { production: false, env: { DATABASE_URL: 'postgres://u:p@localhost/db' } })
    expect(problems).toEqual([])
    expect(config.knit.tasks.pollInterval).toBe(250)
    expect(config.knit.security.hstsPreload).toBe(true)
    expect(config.knit.realtime.backend).toBe('postgres')
    expect(config.knit.security.frameOptions).toBe('SAMEORIGIN')
    expect(config.knit.security.trustedOrigins).toEqual(['https://a.example.com', 'https://b.example.com'])
  })

  it('reads the dev server\'s allowed hosts as host names', () => {
    expect(parseKnitConfig(runtimeConfigDefaults(), dev).config.knit.dev.allowedHosts).toEqual([])
    expect(envName('knit.dev.allowedHosts')).toBe('NUXT_KNIT_DEV_ALLOWED_HOSTS')
    const { config, problems } = parseKnitConfig(withOverrides({ 'knit.dev.allowedHosts': 'myapp.test, .tunnel.example.dev' }), dev)
    expect(problems).toEqual([])
    expect(config.knit.dev.allowedHosts).toEqual(['myapp.test', '.tunnel.example.dev'])
    for (const bad of ['https://myapp.test', 'myapp.test:3000', 'myapp.test/path', '*.example.dev']) {
      expect(errors(withOverrides({ 'knit.dev.allowedHosts': bad }))[0]?.env, bad).toBe('NUXT_KNIT_DEV_ALLOWED_HOSTS')
    }
  })

  it('checks settings that only work together', () => {
    expect(errors(withOverrides({ 'mail.mailer': 'smtp' }))[0]?.env).toBe('NUXT_MAIL_URL')
    expect(errors(withOverrides({ 'knit.cache.driver': 'redis' }))[0]?.env).toBe('NUXT_KNIT_CACHE_URL')
    expect(errors(withOverrides({ 'knit.storage.driver': 's3', 'knit.storage.s3.bucket': 'b' })).map(p => p.env)).toEqual([
      'NUXT_KNIT_STORAGE_S3_ENDPOINT',
      'NUXT_KNIT_STORAGE_S3_REGION',
      'NUXT_KNIT_STORAGE_S3_ACCESS_KEY_ID',
      'NUXT_KNIT_STORAGE_S3_SECRET_ACCESS_KEY',
    ])
    expect(errors(withOverrides({ 'knit.realtime.backend': 'postgres' }))[0]?.env).toBe('DATABASE_URL')
  })

  it('requires the auth secret in production only', () => {
    expect(errors(runtimeConfigDefaults())).toEqual([])
    expect(errors(runtimeConfigDefaults(), { production: true })[0]?.env).toBe('NUXT_BETTER_AUTH_SECRET')
  })

  it('checks URLs and their scheme', () => {
    expect(errors(runtimeConfigDefaults(), { production: false, env: { DATABASE_URL: 'mysql://localhost/db' } })[0]?.message).toMatch(/postgres:\/\//)
    expect(errors(withOverrides({ 'betterAuth.url': 'example.com' }))[0]?.env).toBe('NUXT_BETTER_AUTH_URL')
    expect(parseKnitConfig(withOverrides({ 'betterAuth.url': 'https://example.com/' }), dev).config.betterAuth.url).toBe('https://example.com')
  })

  it('never prints a secret value', () => {
    const [problem] = errors(runtimeConfigDefaults(), { production: false, env: { DATABASE_URL: 'mysql://user:hunter2@db/x' } })
    expect(problem?.message).not.toContain('hunter2')
    expect(problem?.message).toContain('(hidden)')
  })

  it('warns about variables that set nothing, with the closest real name', () => {
    const problems = unknownEnvProblems({ NUXT_KNIT_AUTO_MIGRATES: 'always', NUXT_KNIT_DATA_DIR: 'x', NUXT_PUBLIC_FOO: 'y', HOME: '/' })
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatchObject({ env: 'NUXT_KNIT_AUTO_MIGRATES', level: 'warning' })
    expect(problems[0]?.message).toMatch(/Did you mean NUXT_KNIT_AUTO_MIGRATE\?/)
    expect(closestSetting('NUXT_KNIT_SOMETHING_ELSE_ENTIRELY')).toBeUndefined()
  })
})

describe('config docs', () => {
  it('docs/configuration.md has the current settings tables (`pnpm docs:config`)', () => {
    const doc = readFileSync(join(repo, 'docs/configuration.md'), 'utf8')
    expect(withSettingsTables(doc) === doc, 'Run `pnpm docs:config` to regenerate the tables.').toBe(true)
  })

  it('apps/web/.env.example mentions every setting, and nothing that isn\'t one', () => {
    const example = readFileSync(join(repo, 'apps/web/.env.example'), 'utf8')
    const missing = SETTINGS.filter(s => !s.internal && !example.includes(`${s.env}=`)).map(s => s.env)
    expect(missing).toEqual([])
    const named = [...example.matchAll(/^#?\s*(NUXT_[A-Z0-9_]+)=/gm)].map(m => m[1]!)
    expect(unknownEnvProblems(Object.fromEntries(named.map(name => [name, 'x']))).map(p => p.env)).toEqual([])
  })
})
