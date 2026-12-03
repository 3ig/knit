/**
 * End-to-end: sign-in options on the built app. Two-factor enrolment and sign-in (authenticator
 * code and backup code), `NUXT_KNIT_AUTH_TWO_FACTOR=staff` on the admin API, the admin's
 * "Reset two-factor" action, a generic OpenID Connect sign-in against a mock provider started here,
 * account linking (explicit, by verified email, refused for an unverified one), provider and passkey routes.
 */
import { randomBytes } from 'node:crypto'
import { createServer, request as httpRequest, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setup, url } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestClient, totpCode, type TestClient } from '../../testing'

// --- A tiny OpenID Connect provider: discovery, authorize (auto-approves), token and userinfo.
// No `jwks_uri`, so BetterAuth reads the profile from the userinfo endpoint.
const OIDC_USER = { sub: 'oidc-user-1', email: 'grace@example.com', email_verified: true, name: 'Grace' }
/** The profile the provider answers with; tests switch it to sign in as someone else. */
let oidcProfile: { sub: string, email: string, email_verified: boolean, name: string } = OIDC_USER
const codes = new Map<string, string>()
const oidc: Server = createServer((req, res) => {
  const base = `http://127.0.0.1:${(oidc.address() as AddressInfo).port}`
  const reqUrl = new URL(req.url ?? '/', base)
  const json = (status: number, body: unknown): void => {
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(body))
  }
  if (reqUrl.pathname === '/.well-known/openid-configuration') {
    return json(200, {
      issuer: base,
      authorization_endpoint: `${base}/authorize`,
      token_endpoint: `${base}/token`,
      userinfo_endpoint: `${base}/userinfo`,
      response_types_supported: ['code'],
      subject_types_supported: ['public'],
      id_token_signing_alg_values_supported: ['RS256'],
    })
  }
  if (reqUrl.pathname === '/authorize') {
    const code = randomBytes(8).toString('hex')
    codes.set(code, reqUrl.searchParams.get('client_id') ?? '')
    const back = new URL(reqUrl.searchParams.get('redirect_uri') ?? '')
    back.searchParams.set('code', code)
    back.searchParams.set('state', reqUrl.searchParams.get('state') ?? '')
    res.writeHead(302, { location: back.toString() })
    return res.end()
  }
  if (reqUrl.pathname === '/token' && req.method === 'POST') {
    let body = ''
    req.on('data', (chunk: Buffer) => (body += chunk.toString()))
    req.on('end', () => {
      const code = new URLSearchParams(body).get('code') ?? ''
      if (!codes.delete(code)) return json(400, { error: 'invalid_grant' })
      json(200, { access_token: `token-${code}`, token_type: 'Bearer', expires_in: 3600, scope: 'openid email profile' })
    })
    return
  }
  if (reqUrl.pathname === '/userinfo') {
    return req.headers.authorization?.startsWith('Bearer token-') ? json(200, oidcProfile) : json(401, { error: 'invalid_token' })
  }
  json(404, { error: 'not_found' })
})
await new Promise<void>(resolve => oidc.listen(0, '127.0.0.1', resolve))
const oidcBase = `http://127.0.0.1:${(oidc.address() as AddressInfo).port}`

Object.assign(process.env, {
  NUXT_KNIT_DATA_DIR: 'memory://',
  NUXT_KNIT_AUTO_MIGRATE: 'always',
  NUXT_KNIT_ALLOW_SETUP: 'always',
  NUXT_BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
  NUXT_BETTER_AUTH_RATE_LIMIT: 'false',
  NUXT_KNIT_STORAGE_DIR: mkdtempSync(join(tmpdir(), 'knit-e2e-uploads-')),
  NUXT_KNIT_AUTH_TWO_FACTOR: 'staff',
  NUXT_KNIT_AUTH_PROVIDERS_GITHUB_CLIENT_ID: 'github-client-id',
  NUXT_KNIT_AUTH_PROVIDERS_GITHUB_CLIENT_SECRET: 'github-client-secret',
  NUXT_KNIT_AUTH_OIDC_DISCOVERY_URL: `${oidcBase}/.well-known/openid-configuration`,
  NUXT_KNIT_AUTH_OIDC_CLIENT_ID: 'knit-e2e',
  NUXT_KNIT_AUTH_OIDC_CLIENT_SECRET: 'knit-e2e-secret',
  NUXT_KNIT_AUTH_OIDC_LABEL: 'Mock SSO',
})

await setup({
  rootDir: fileURLToPath(new URL('../../../../apps/web', import.meta.url)),
  server: true,
  browser: false,
})

afterAll(() => new Promise<void>(resolve => oidc.close(() => resolve())))

const ADMIN = { name: 'Ada', email: 'ada@example.com', password: 'correct-horse-battery' }

/** The first admin's authenticator secret, once enrolled: later tests sign in as the admin with it. */
let adminTotpURI = ''

/** Sends `path` exactly as written: `fetch` would resolve its dot segments before sending. */
function rawRequest(method: string, path: string, body?: unknown): Promise<{ status: number, body: string }> {
  const target = new URL(url('/'))
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body)
    const req = httpRequest({
      host: target.hostname,
      port: target.port,
      method,
      path,
      headers: payload === undefined ? {} : { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) },
    }, (res) => {
      let text = ''
      res.on('data', (chunk: Buffer) => (text += chunk.toString()))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: text }))
    })
    req.on('error', reject)
    req.end(payload)
  })
}

interface ErrorBody { statusMessage?: string, message?: string, data?: { code?: string } }

describe('sign-in options', () => {
  let admin: TestClient
  let totpURI = ''
  let backupCodes: string[] = []
  beforeAll(async () => {
    admin = createTestClient(url('/'))
    expect((await admin.post('/api/_knit/setup', ADMIN)).status).toBe(201)
  })

  it('lists the enabled methods without secrets', async () => {
    const res = await admin.get<Record<string, unknown>>('/api/_knit/auth/options')
    expect(res.status).toBe(200)
    expect(res.data).toEqual({
      providers: [{ id: 'github', label: 'GitHub', icon: 'i-lucide-github' }],
      oidc: { label: 'Mock SSO' },
      twoFactor: 'staff',
      passkeys: true,
      organizations: false,
      apiTokens: false,
    })
    expect(JSON.stringify(res.data)).not.toContain('secret')
  })

  it('refuses a superuser without two-factor on the admin API (KNIT_E1908)', async () => {
    await admin.signIn(ADMIN.email, ADMIN.password)
    const res = await admin.get<ErrorBody>('/api/_admin')
    expect(res.status).toBe(403)
    expect(res.data.data?.code).toBe('KNIT_E1908')
    // The admin user screens behind requireAdminAccess are refused the same way.
    expect((await admin.get<ErrorBody>('/api/_knit/auth/users')).status).toBe(403)
  })

  it('enrols in two-factor with an authenticator code, then lets the admin in', async () => {
    const enable = await admin.post<{ totpURI: string, backupCodes: string[] }>('/api/auth/two-factor/enable', { password: ADMIN.password })
    expect(enable.status).toBe(200)
    expect(enable.data.totpURI).toMatch(/^otpauth:\/\/totp\//)
    expect(enable.data.backupCodes.length).toBeGreaterThan(0)
    totpURI = enable.data.totpURI
    adminTotpURI = totpURI
    backupCodes = enable.data.backupCodes
    // Not on until a code from the app is confirmed.
    expect((await admin.get('/api/_admin')).status).toBe(403)
    expect((await admin.post('/api/auth/two-factor/verify-totp', { code: totpCode(totpURI) })).status).toBe(200)
    expect((await admin.get('/api/_admin')).status).toBe(200)
  })

  it('asks for the second factor at sign-in: authenticator code', async () => {
    await admin.signOut()
    const firstStep = await admin.post<{ twoFactorRedirect?: boolean }>('/api/auth/sign-in/email', { email: ADMIN.email, password: ADMIN.password })
    expect(firstStep.data.twoFactorRedirect).toBe(true)
    // The password alone signs nobody in.
    expect((await admin.get('/api/auth/get-session')).data).toBeNull()
    expect((await admin.post('/api/auth/two-factor/verify-totp', { code: '000000' })).status).not.toBe(200)
    await admin.signOut()
    await expect(admin.signIn(ADMIN.email, ADMIN.password)).rejects.toThrow(/second factor/)
    await admin.signIn(ADMIN.email, ADMIN.password, { totp: totpURI })
    expect((await admin.get('/api/_admin')).status).toBe(200)
  })

  it('accepts each backup code once', async () => {
    const [code] = backupCodes
    await admin.signOut()
    await admin.signIn(ADMIN.email, ADMIN.password, { backupCode: code! })
    expect((await admin.get('/api/_admin')).status).toBe(200)
    await admin.signOut()
    await expect(admin.signIn(ADMIN.email, ADMIN.password, { backupCode: code! })).rejects.toThrow(/two-factor step/)
    await admin.signIn(ADMIN.email, ADMIN.password, { totp: totpURI })
  })

  it('renders the security and two-factor pages', async () => {
    const security = await admin.get<string>('/accounts/security')
    expect(security.status).toBe(200)
    expect(security.data).toContain('Two-factor authentication')
    expect(security.data).toContain('Passkeys')
    expect(security.data).toContain('Connected accounts')
    const twoFactorPage = await fetch(url('/accounts/two-factor'))
    expect(twoFactorPage.status).toBe(200)
    expect(await twoFactorPage.text()).toContain('authenticator app')
  })

  it('shows sign-in methods on the admin user screen and resets a staff user\'s two-factor', async () => {
    const staff = createTestClient(url('/'))
    const signup = await staff.post<{ user: { id: string } }>('/api/auth/sign-up/email', { name: 'Ed', email: 'ed@example.com', password: 'editor-password-1' })
    expect(signup.status).toBe(200)
    const id = signup.data.user.id
    expect((await admin.put(`/api/_knit/auth/users/${id}`, { staff: true })).status).toBe(200)
    const enable = await staff.post<{ totpURI: string }>('/api/auth/two-factor/enable', { password: 'editor-password-1' })
    expect((await staff.post('/api/auth/two-factor/verify-totp', { code: totpCode(enable.data.totpURI) })).status).toBe(200)

    const before = await admin.get<{ signIn: { password: boolean, providers: string[], twoFactor: boolean, passkeys: number } }>(`/api/_knit/auth/users/${id}`)
    expect(before.data.signIn).toEqual({ password: true, providers: [], twoFactor: true, passkeys: 0 })

    const reset = await admin.post<{ message: string }>(`/api/_admin/users/${id}/_object_actions/reset-two-factor`, { input: {} })
    expect(reset.status).toBe(200)
    expect((await admin.get<{ signIn: { twoFactor: boolean } }>(`/api/_knit/auth/users/${id}`)).data.signIn.twoFactor).toBe(false)
    const history = await admin.get<{ entries: { actionFlag: string, changeMessage: { action?: string } }[] }>(`/api/_admin/users/${id}/history`)
    expect(history.data.entries[0]).toMatchObject({ actionFlag: 'action', changeMessage: { action: 'Reset two-factor' } })
    // Signs in with the password alone again.
    await staff.signOut()
    await staff.signIn('ed@example.com', 'editor-password-1')
  })

  it('leaves non-staff users alone', async () => {
    const member = createTestClient(url('/'))
    expect((await member.post('/api/auth/sign-up/email', { name: 'Mo', email: 'mo@example.com', password: 'member-password-1' })).status).toBe(200)
    const res = await member.get<ErrorBody>('/api/_admin')
    expect(res.status).toBe(403)
    expect(res.data.data?.code).not.toBe('KNIT_E1908')
  })
})

describe('providers', () => {
  it('signs in with the generic OpenID Connect provider', async () => {
    const visitor = createTestClient(url('/'))
    const start = await visitor.post<{ url: string, redirect: boolean }>('/api/auth/sign-in/social', { provider: 'oidc', callbackURL: '/accounts/profile' })
    expect(start.status).toBe(200)
    expect(start.data.url.startsWith(`${oidcBase}/authorize?`)).toBe(true)
    expect(new URL(start.data.url).searchParams.get('redirect_uri')).toBe(url('/api/auth/callback/oidc'))

    // The provider approves and sends the browser back with a code.
    const authorize = await fetch(start.data.url, { redirect: 'manual' })
    const callback = new URL(authorize.headers.get('location') ?? '')
    const back = await visitor.get(`${callback.pathname}${callback.search}`)
    expect(back.status).toBe(302)
    expect(back.headers.get('location')).toMatch(/\/accounts\/profile$/)

    const session = await visitor.get<{ user: { email: string, name: string, emailVerified: boolean } } | null>('/api/auth/get-session')
    expect(session.data?.user).toMatchObject({ email: OIDC_USER.email, name: OIDC_USER.name, emailVerified: true })
    const accounts = await visitor.get<{ providerId: string }[]>('/api/auth/list-accounts')
    expect(accounts.data.map(a => a.providerId)).toEqual(['oidc'])
  })

  /** Follows the provider round trip for `start` (a sign-in or link answer) and returns the callback's redirect. */
  async function roundTrip(client: TestClient, start: { url: string }): Promise<string> {
    const authorize = await fetch(start.url, { redirect: 'manual' })
    const callback = new URL(authorize.headers.get('location') ?? '')
    const back = await client.get(`${callback.pathname}${callback.search}`)
    expect(back.status).toBe(302)
    return back.headers.get('location') ?? ''
  }
  async function passwordUser(name: string, email: string): Promise<TestClient> {
    const client = createTestClient(url('/'))
    expect((await client.post('/api/auth/sign-up/email', { name, email, password: 'linking-password-1' })).status).toBe(200)
    return client
  }
  /** Marks a user's email as verified, as an admin would in the admin. */
  async function verifyEmail(email: string): Promise<void> {
    const root = createTestClient(url('/'))
    await root.signIn(ADMIN.email, ADMIN.password, { totp: adminTotpURI })
    const [found] = (await root.get<{ id: string }[]>(`/api/_knit/auth/users?q=${email}`)).data
    expect((await root.patch(`/api/_admin/users/${found!.id}`, { emailVerified: true })).status).toBe(200)
  }
  const providersOf = async (client: TestClient): Promise<string[]> =>
    (await client.get<{ providerId: string }[]>('/api/auth/list-accounts')).data.map(a => a.providerId).sort()

  it('links a provider to the signed-in account from the security page', async () => {
    const lin = await passwordUser('Lin', 'lin@example.com')
    oidcProfile = { sub: 'oidc-lin', email: 'lin@example.com', email_verified: true, name: 'Lin' }
    try {
      const start = await lin.post<{ url: string }>('/api/auth/link-social', { provider: 'oidc', callbackURL: '/accounts/security' })
      expect(start.status).toBe(200)
      expect(await roundTrip(lin, start.data)).toMatch(/\/accounts\/security$/)
      expect(await providersOf(lin)).toEqual(['credential', 'oidc'])
      // Unlinking leaves the password.
      // What the security page sends: BetterAuth's own id of the account row.
      const accounts = (await lin.get<{ id: string, providerId: string }[]>('/api/auth/list-accounts')).data
      const unlinked = await lin.post('/api/auth/unlink-account', { accountId: accounts.find(a => a.providerId === 'oidc')!.id })
      expect(unlinked.status, JSON.stringify(unlinked.data)).toBe(200)
      expect(await providersOf(lin)).toEqual(['credential'])
    }
    finally {
      oidcProfile = OIDC_USER
    }
  })

  it('links a provider with a different email when the signed-in user asks', async () => {
    const mia = await passwordUser('Mia', 'mia@example.com')
    oidcProfile = { sub: 'oidc-mia-work', email: 'mia@work.example', email_verified: true, name: 'Mia' }
    try {
      const start = await mia.post<{ url: string }>('/api/auth/link-social', { provider: 'oidc', callbackURL: '/accounts/security' })
      expect(await roundTrip(mia, start.data)).toMatch(/\/accounts\/security$/)
      expect(await providersOf(mia)).toEqual(['credential', 'oidc'])
    }
    finally {
      oidcProfile = OIDC_USER
    }
  })

  it('joins an existing account at sign-in only when both the provider and the account have verified the email', async () => {
    const kim = await passwordUser('Kim', 'kim@example.com')
    oidcProfile = { sub: 'oidc-kim', email: 'kim@example.com', email_verified: true, name: 'Kim' }
    try {
      // The account's own address is unverified: someone may have registered it before its owner.
      const early = createTestClient(url('/'))
      const first = await early.post<{ url: string }>('/api/auth/sign-in/social', { provider: 'oidc', callbackURL: '/accounts/profile' })
      expect(await roundTrip(early, first.data)).toMatch(/error=account_not_linked/)
      expect(await providersOf(kim)).toEqual(['credential'])

      await verifyEmail('kim@example.com')
      const visitor = createTestClient(url('/'))
      const start = await visitor.post<{ url: string }>('/api/auth/sign-in/social', { provider: 'oidc', callbackURL: '/accounts/profile' })
      expect(await roundTrip(visitor, start.data)).toMatch(/\/accounts\/profile$/)
      const session = await visitor.get<{ user: { email: string } } | null>('/api/auth/get-session')
      expect(session.data?.user.email).toBe('kim@example.com')
      expect(await providersOf(kim)).toEqual(['credential', 'oidc'])
    }
    finally {
      oidcProfile = OIDC_USER
    }
  })

  it('does not join an existing account when the provider has not verified the email', async () => {
    const lee = await passwordUser('Lee', 'lee@example.com')
    await verifyEmail('lee@example.com')
    oidcProfile = { sub: 'oidc-lee', email: 'lee@example.com', email_verified: false, name: 'Not Lee' }
    try {
      const visitor = createTestClient(url('/'))
      const start = await visitor.post<{ url: string }>('/api/auth/sign-in/social', { provider: 'oidc', callbackURL: '/accounts/profile' })
      expect(await roundTrip(visitor, start.data)).toMatch(/error=account_not_linked/)
      expect((await visitor.get<unknown>('/api/auth/get-session')).data).toBeNull()
      expect(await providersOf(lee)).toEqual(['credential'])
    }
    finally {
      oidcProfile = OIDC_USER
    }
  })

  it('refuses a staff member\'s provider sign-in while two-factor is required for staff (it never asks for the code)', async () => {
    oidcProfile = { sub: 'oidc-staffer', email: 'staffer@example.com', email_verified: true, name: 'Staffer' }
    try {
      const first = createTestClient(url('/'))
      const start = await first.post<{ url: string }>('/api/auth/sign-in/social', { provider: 'oidc', callbackURL: '/accounts/profile' })
      expect(await roundTrip(first, start.data)).toMatch(/\/accounts\/profile$/)
      const root = createTestClient(url('/'))
      await root.signIn(ADMIN.email, ADMIN.password, { totp: adminTotpURI })
      const [found] = (await root.get<{ id: string }[]>('/api/_knit/auth/users?q=staffer@example.com')).data
      expect((await root.put(`/api/_knit/auth/users/${found!.id}`, { staff: true })).status).toBe(200)

      const again = createTestClient(url('/'))
      const retry = await again.post<{ url: string }>('/api/auth/sign-in/social', { provider: 'oidc', callbackURL: '/accounts/profile' })
      expect(await roundTrip(again, retry.data)).toMatch(/error=unable_to_create_session/)
      expect((await again.get<unknown>('/api/auth/get-session')).data).toBeNull()
    }
    finally {
      oidcProfile = OIDC_USER
    }
  })

  it('sends GitHub sign-in to GitHub with Knit\'s callback URL', async () => {
    const visitor = createTestClient(url('/'))
    const res = await visitor.post<{ url: string }>('/api/auth/sign-in/social', { provider: 'github', callbackURL: '/' })
    expect(res.status).toBe(200)
    const target = new URL(res.data.url)
    expect(target.origin).toBe('https://github.com')
    expect(target.searchParams.get('client_id')).toBe('github-client-id')
    expect(target.searchParams.get('redirect_uri')).toBe(url('/api/auth/callback/github'))
  })

  it('refuses a provider that is not configured (KNIT_E1909)', async () => {
    const visitor = createTestClient(url('/'))
    const res = await visitor.post<ErrorBody>('/api/auth/sign-in/social', { provider: 'google', callbackURL: '/' })
    expect(res.status).toBe(404)
    expect(res.data.data?.code).toBe('KNIT_E1909')
  })

  it('refuses the organization routes and hides the pages while organizations are off', async () => {
    const visitor = createTestClient(url('/'))
    for (const [method, path] of [['POST', '/api/auth/organization/create'], ['GET', '/api/auth/organization/list'], ['POST', '/api/auth/organization/accept-invitation']] as const) {
      const res = method === 'POST' ? await visitor.post<ErrorBody>(path, {}) : await visitor.get<ErrorBody>(path)
      expect(res.status, path).toBe(404)
      expect(res.data.data?.code).toBe('KNIT_E1909')
    }
    const admin = createTestClient(url('/'))
    await admin.signIn(ADMIN.email, ADMIN.password, { totp: adminTotpURI })
    expect((await admin.get('/accounts/organizations')).status).toBe(404)
    const index = await admin.get<{ groups: { models: { slug: string }[] }[] }>('/api/_admin')
    expect(index.data.groups.flatMap(g => g.models.map(m => m.slug))).not.toContain('organizations')
  })

  it('refuses a turned-off or admin auth route written with dot segments, encoded dots or doubled slashes', async () => {
    // Sent as written: the server sees the dots, BetterAuth would see the resolved path.
    const spellings = (route: string): string[] => [
      `/api/auth/./${route}`,
      `/api/auth/x/../${route}`,
      `/api/auth/%2e/${route}`,
      `/api/auth/x/%2e%2E/${route}`,
      `/api/auth//${route}`,
      `/api/auth/\\${route}`,
      `/api/auth/${route.replace('/', '/./')}`,
    ]
    for (const path of spellings('organization/create')) {
      const res = await rawRequest('POST', path, { name: 'Sneaky', slug: 'sneaky' })
      expect(res.status, path).toBe(404)
    }
    for (const path of [...spellings('organization/list'), ...spellings('admin/list-users')]) {
      const res = await rawRequest('GET', path)
      expect(res.status, path).toBe(404)
      expect(res.body, path).not.toContain(ADMIN.email)
    }
    // The plain spelling of an allowed route still answers.
    expect((await rawRequest('GET', '/api/auth/get-session')).status).toBe(200)
  })

  it('renders the provider and passkey buttons on the sign-in pages', async () => {
    const login = await (await fetch(url('/accounts/login'))).text()
    expect(login).toContain('Continue with GitHub')
    expect(login).toContain('Continue with Mock SSO')
    expect(login).toContain('Sign in with a passkey')
    const signup = await (await fetch(url('/accounts/signup'))).text()
    expect(signup).toContain('Continue with GitHub')
    const adminLogin = await (await fetch(url('/admin/login'))).text()
    expect(adminLogin).toContain('Continue with Mock SSO')
  })

  it('allows the profile pictures of enabled providers in the CSP', async () => {
    const res = await fetch(url('/accounts/login'))
    expect(res.headers.get('content-security-policy')).toMatch(/img-src [^;]*https:\/\/avatars\.githubusercontent\.com/)
  })
})

describe('passkeys', () => {
  // A full WebAuthn ceremony needs a (virtual) authenticator; this checks the server side answers.
  it('answers the registration options for a signed-in user only', async () => {
    const visitor = createTestClient(url('/'))
    expect((await visitor.get('/api/auth/passkey/generate-register-options')).status).toBe(401)
    expect((await visitor.post('/api/auth/sign-up/email', { name: 'Pat', email: 'pat@example.com', password: 'passkey-password-1' })).status).toBe(200)
    const res = await visitor.get<{ challenge: string, rp: { name: string, id: string }, user: { name: string } }>('/api/auth/passkey/generate-register-options')
    expect(res.status).toBe(200)
    expect(res.data.challenge).toEqual(expect.any(String))
    expect(res.data.rp.name).toBeTruthy()
    const list = await visitor.get<unknown[]>('/api/auth/passkey/list-user-passkeys')
    expect(list.data).toEqual([])
  })
})
