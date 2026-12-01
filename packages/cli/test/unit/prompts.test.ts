import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { requireTerminal, wantsInput } from '../../src/auth'

describe('non-interactive flags', () => {
  it('prompts by default', () => {
    expect(wantsInput({ input: true, yes: false })).toBe(true)
  })

  it.each([
    ['--no-input', { input: false, yes: false }],
    ['--yes', { input: true, yes: true }],
    ['--noinput', { input: true, yes: false, noinput: true }],
  ])('%s turns prompts off', (_flag, args) => {
    expect(wantsInput(args)).toBe(false)
  })
})

describe('prompting without a terminal', () => {
  let isTTY: PropertyDescriptor | undefined
  const setTTY = (value: boolean): void => {
    Object.defineProperty(process.stdin, 'isTTY', { value, configurable: true })
  }
  beforeEach(() => {
    isTTY = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY')
  })
  afterEach(() => {
    if (isTTY) Object.defineProperty(process.stdin, 'isTTY', isTTY)
    else Reflect.deleteProperty(process.stdin, 'isTTY')
  })

  it('fails with one line naming the flag and the variable to use', () => {
    setTTY(false)
    const attempt = (): void => requireTerminal('createsuperuser', 'Pass --no-input with --email <address>, and set KNIT_SUPERUSER_PASSWORD.')
    expect(attempt).toThrow('`createsuperuser` needs to ask for input, but there is no terminal. Pass --no-input with --email <address>, and set KNIT_SUPERUSER_PASSWORD.')
    try {
      attempt()
    }
    catch (error) {
      expect(error instanceof Error && error.message.includes('\n')).toBe(false)
    }
  })

  it('lets the prompt run in a terminal', () => {
    setTTY(true)
    expect(() => requireTerminal('flush', 'Pass --no-input.')).not.toThrow()
  })
})

// Each test starts the CLI as its own process; a busy CI machine needs more than the default 5 s.
describe('commands that prompt, run without a terminal', { timeout: 30_000 }, () => {
  const bin = fileURLToPath(new URL('../../bin/knit.mjs', import.meta.url))
  const knit = (...args: string[]) => spawnSync(process.execPath, [bin, ...args], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' })

  it.each([
    [['flush'], /--no-input \(or --yes\)/],
    [['createsuperuser'], /--no-input with --email <address>, and set KNIT_SUPERUSER_PASSWORD/],
    [['changepassword', 'ada@example.com'], /--no-input and set KNIT_NEW_PASSWORD/],
  ])('knit %j exits 1 with the way out', (args, hint) => {
    const result = knit(...args)
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/needs to ask for input, but there is no terminal/)
    expect(result.stderr).toMatch(hint)
    expect(result.stdout).toBe('')
  })

  it('knit --version prints the package version', () => {
    const result = knit('--version')
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toMatch(/^\d+\.\d+\.\d+/)
  })
})
