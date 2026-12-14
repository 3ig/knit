/**
 * End-to-end: `knit.accounts.allowSignup: false` closes every way to create one's own account:
 * BetterAuth's email sign-up, the /accounts/signup page and sign-up through an OpenID Connect
 * provider. An organization invitation doesn't open it either. The setup wizard (BetterAuth's admin
 * API, like `pnpm manage createsuperuser`) still creates users, and so does the admin's "Add user"
 * (with a password, or with an emailed link to choose one); they sign in.
 */
import { randomBytes } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setup, url } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestClient, testAppConfig, type TestClient } from '../../testing'

// A tiny OpenID Connect provider that approves anyone as `profile` (see test/e2e/sign-in.test.ts).
const profile = { sub: 'oidc-newcomer', email: 'newcomer@example.com', email_verified: true, name: 'Newcomer' }
const codes = new Set<string>()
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
    codes.add(code)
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
      if (!codes.delete(new URLSearchParams(body).get('code') ?? '')) return json(400, { error: 'invalid_grant' })
      json(200, { access_token: 'token-ok', token_type: 'Bearer', expires_in: 3600, scope: 'openid email profile' })
    })
    return
  }
  if (reqUrl.pathname === '/userinfo') return json(200, profile)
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
  NUXT_MAIL_MAILER: 'memory',
  NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED: 'true',
  NUXT_KNIT_AUTH_OIDC_DISCOVERY_URL: `${oidcBase}/.well-known/openid-configuration`,
  NUXT_KNIT_AUTH_OIDC_CLIENT_ID: 'knit-e2e',
  NUXT_KNIT_AUTH_OIDC_CLIENT_SECRET: 'knit-e2e-secret',
})

await setup({
  rootDir: fileURLToPath(new URL('../../../../apps/web', import.meta.url)),
  server: true,
  browser: false,
  nuxtConfig: {
    // Wins over apps/web's own app.config.ts, which opens sign-up for the example blog.
    ...testAppConfig({ knit: { accounts: { allowSignup: false } } }),
    // GET /api/_test/outbox: the emails sent, to follow the welcome link.
    extends: [fileURLToPath(new URL('../fixtures/outbox', import.meta.url))],
  },
})

afterAll(() => new Promise<void>(resolve => oidc.close(() => resolve())))

const ADMIN = { name: 'Ada', email: 'ada@example.com', password: 'correct-horse-battery' }

describe('sign-up closed (allowSignup: false)', () => {
  let admin: TestClient
  beforeAll(async () => {
    admin = createTestClient(url('/'))
    // The setup wizard creates the first admin through BetterAuth's admin API: not sign-up.
    expect((await admin.post('/api/_knit/setup', ADMIN)).status).toBe(201)
    await admin.signIn(ADMIN.email, ADMIN.password)
  })

  /** Every user's email, read through the admin API. */
  async function emails(): Promise<string[]> {
    const res = await admin.get<{ items: { email: string }[] }>('/api/_admin/users?perPage=100')
    expect(res.status).toBe(200)
    return res.data.items.map(u => u.email)
  }

  it('refuses BetterAuth\'s email sign-up and creates no user', async () => {
    const visitor = createTestClient(url('/'))
    const res = await visitor.post('/api/auth/sign-up/email', { name: 'Eve', email: 'eve@example.com', password: 'eve-password-123' })
    expect(res.status).toBeGreaterThanOrEqual(400)
    expect(await emails()).toEqual([ADMIN.email])
  })

  it('answers 404 on /accounts/signup', async () => {
    const res = await fetch(url('/accounts/signup'), { redirect: 'manual' })
    expect(res.status).toBe(404)
  })

  it('refuses sign-up through an OpenID Connect provider and creates no user', async () => {
    const visitor = createTestClient(url('/'))
    const start = await visitor.post<{ url: string }>('/api/auth/sign-in/social', { provider: 'oidc', callbackURL: '/accounts/profile' })
    expect(start.status).toBe(200)
    const authorize = await fetch(start.data.url, { redirect: 'manual' })
    const callback = new URL(authorize.headers.get('location') ?? '')
    const back = await visitor.get(`${callback.pathname}${callback.search}`)
    expect(back.status).toBe(302)
    expect(back.headers.get('location')).toMatch(/error=signup_disabled/)
    expect((await visitor.get<unknown>('/api/auth/get-session')).data).toBeNull()
    expect(await emails()).toEqual([ADMIN.email])
  })

  it('does not let an organization invitation create an account', async () => {
    const org = await admin.post<{ id: string }>('/api/auth/organization/create', { name: 'Acme', slug: 'acme' })
    expect(org.status).toBe(200)
    const invite = await admin.post<{ id: string }>('/api/auth/organization/invite-member', { email: 'invitee@example.com', role: 'member', organizationId: org.data.id })
    expect(invite.status).toBe(200)
    const invitee = createTestClient(url('/'))
    expect((await invitee.post('/api/auth/sign-up/email', { name: 'Ivy', email: 'invitee@example.com', password: 'ivy-password-123' })).status).toBeGreaterThanOrEqual(400)
    expect((await invitee.post('/api/auth/organization/accept-invitation', { invitationId: invite.data.id })).status).toBe(401)
    expect(await emails()).toEqual([ADMIN.email])
  })

  it('tells the sign-in page not to offer sign-up', async () => {
    const html = await (await fetch(url('/accounts/login'))).text()
    expect(html).not.toContain('href="/accounts/signup')
  })

  describe('the admin\'s Add user', () => {
    interface Mail { to: string[], subject: string, text: string }

    it('adds a user with a password, who signs in', async () => {
      const res = await admin.post<{ id: string, invited: boolean }>('/api/_knit/auth/users', { email: 'Pat@Example.com', name: 'Pat', password: 'pat-password-123' })
      expect(res.status).toBe(201)
      expect(res.data.invited).toBe(false)
      const pat = createTestClient(url('/'))
      await pat.signIn('pat@example.com', 'pat-password-123')
      const session = await pat.get<{ user: { email: string, role: string, emailVerified: boolean } }>('/api/auth/get-session')
      expect(session.data.user).toMatchObject({ email: 'pat@example.com', role: 'user', emailVerified: true })
      // Recorded in the admin history.
      const history = await admin.get<{ items: { objectId: string, actionFlag: string }[] }>('/api/_admin/log-entries?perPage=100')
      expect(history.data.items.some(e => e.objectId === res.data.id && e.actionFlag === 'add')).toBe(true)
    })

    it('adds a user without a password, who chooses one from the welcome email', async () => {
      const res = await admin.post<{ id: string, invited: boolean }>('/api/_knit/auth/users', { email: 'wren@example.com', name: 'Wren', staff: true })
      expect(res.status).toBe(201)
      expect(res.data.invited).toBe(true)
      let mail: Mail | undefined
      for (let i = 0; i < 50 && !mail; i++) {
        mail = (await admin.get<Mail[]>('/api/_test/outbox')).data.find(m => m.to.includes('wren@example.com'))
        if (!mail) await new Promise(resolve => setTimeout(resolve, 100))
      }
      expect(mail?.subject).toMatch(/account/i)
      expect(mail?.text).toContain('choose your password')
      const link = new URL(mail!.text.split('\n').find(line => line.startsWith('http'))!)
      expect(link.origin).toBe(new URL(url('/')).origin)
      expect(link.pathname).toBe('/accounts/password-reset/confirm')
      expect(link.searchParams.get('welcome')).toBe('1')
      expect((await fetch(link)).status).toBe(200)
      const token = link.searchParams.get('token')!
      const wren = createTestClient(url('/'))
      expect((await wren.post('/api/auth/reset-password', { token, newPassword: 'wren-password-123' })).status).toBe(200)
      await wren.signIn('wren@example.com', 'wren-password-123')
      const session = await wren.get<{ user: { role: string } }>('/api/auth/get-session')
      expect(session.data.user.role).toBe('staff')
    })

    it('refuses an address that already has an account', async () => {
      expect((await admin.post('/api/_knit/auth/users', { email: 'pat@example.com', password: 'another-password' })).status).toBe(409)
    })

    it('needs auth.add_user, and only superusers add superusers', async () => {
      const pat = createTestClient(url('/'))
      await pat.signIn('pat@example.com', 'pat-password-123')
      expect((await pat.post('/api/_knit/auth/users', { email: 'x@example.com', password: 'x-password-123' })).status).toBe(403)

      // Wren is staff: give her auth.add_user.
      const perms = (await admin.get<{ id: number, perm: string }[]>('/api/_knit/auth/permissions')).data
      const users = (await admin.get<{ id: string, email: string }[]>('/api/_knit/auth/users?q=wren')).data
      await admin.put(`/api/_knit/auth/users/${users[0]!.id}`, { permissionIds: perms.filter(p => p.perm === 'auth.add_user' || p.perm === 'auth.view_user').map(p => p.id) })
      const wren = createTestClient(url('/'))
      await wren.signIn('wren@example.com', 'wren-password-123')
      expect((await wren.post('/api/_knit/auth/users', { email: 'boss@example.com', password: 'boss-password-1', superuser: true })).status).toBe(403)
      expect((await wren.post('/api/_knit/auth/users', { email: 'sam@example.com', password: 'sam-password-12' })).status).toBe(201)
      // The generic create API stays closed: it would skip BetterAuth's password hashing.
      expect((await admin.post('/api/_admin/users', { email: 'raw@example.com' })).status).toBe(403)
    })

    it('points the users admin\'s Add button at the Add user page', async () => {
      const meta = await admin.get<{ addPage: string | null, permissions: { create: boolean } }>('/api/_admin/users/_meta')
      expect(meta.data).toMatchObject({ addPage: '/admin/auth/users/new', permissions: { create: true } })
      const page = await admin.get<string>('/admin/auth/users/new')
      expect(page.status).toBe(200)
    })
  })
})
