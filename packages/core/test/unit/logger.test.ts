import { afterEach, describe, expect, it, vi } from 'vitest'
import { configureLogger, createLogger, getLogger, loggerSettingsFrom } from '../../server/lib/logger'

/** Captures what the JSON transport writes (one JSON string per call) for every console level. */
function capture() {
  const lines: Record<string, unknown>[] = []
  const push = (value: unknown) => lines.push(JSON.parse(String(value)) as Record<string, unknown>)
  for (const level of ['trace', 'debug', 'info', 'warn', 'error', 'log'] as const) {
    vi.spyOn(console, level).mockImplementation(push)
  }
  return lines
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('loggerSettingsFrom', () => {
  it('defaults to pretty/debug in dev and json/info in production', () => {
    expect(loggerSettingsFrom(undefined, true)).toMatchObject({ format: 'pretty', level: 'debug' })
    expect(loggerSettingsFrom(undefined, false)).toMatchObject({ format: 'json', level: 'info' })
  })

  it('honours explicit settings and ignores invalid ones', () => {
    expect(loggerSettingsFrom({ level: 'WARN', format: 'json', redact: 'ssn, card.number' }, true))
      .toEqual({ level: 'warn', format: 'json', redact: ['ssn', 'card.number'] })
    expect(loggerSettingsFrom({ level: 'loud', format: 'xml' }, false)).toMatchObject({ level: 'info', format: 'json' })
  })
})

describe('json logger', () => {
  it('writes one JSON object per line with level, time and message', () => {
    const lines = capture()
    createLogger({ level: 'info', format: 'json' }).withMetadata({ status: 200 }).info('GET / 200')
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({ level: 'info', msg: 'GET / 200', status: 200 })
    expect(typeof lines[0]!.time).toBe('string')
  })

  it('redacts secrets anywhere, plus configured paths', () => {
    const lines = capture()
    createLogger({ level: 'info', format: 'json', redact: ['ssn'] })
      .withMetadata({ password: 'hunter2', user: { email: 'a@b.c', token: 't0k3n' }, ssn: '123' })
      .info('signup')
    expect(lines[0]).toMatchObject({ password: '[REDACTED]', user: { email: 'a@b.c', token: '[REDACTED]' }, ssn: '[REDACTED]' })
  })

  it('drops messages below the configured level', () => {
    const lines = capture()
    const log = createLogger({ level: 'warn', format: 'json' })
    log.info('quiet')
    log.debug('quieter')
    log.warn('loud')
    expect(lines.map(l => l.msg)).toEqual(['loud'])
  })

  it('serializes errors with their message and stack', () => {
    const lines = capture()
    createLogger({ level: 'info', format: 'json' }).withError(new Error('boom')).error('failed')
    const err = lines[0]!.err as { message: string, stack: string }
    expect(err.message).toBe('boom')
    expect(err.stack).toContain('logger.test.ts')
  })
})

describe('getLogger', () => {
  it('prefixes scoped loggers and reuses them', () => {
    const lines = capture()
    configureLogger({ level: 'info', format: 'json' })
    expect(getLogger('tasks')).toBe(getLogger('tasks'))
    getLogger('tasks').info('queued')
    expect(lines[0]!.msg).toBe('[knit:tasks] queued')
  })
})
