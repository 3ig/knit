/**
 * End-to-end: organizations on the built app with NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED=true. Create
 * an organization, invite by email (read from the memory mailer's outbox), accept as the invited
 * user, switch the active organization, and organization-scoped rows (the test-only layer in
 * test/fixtures/organizations) through `useModel().as()`, a resource and the admin, with role rules.
 * The routes refused while organizations are off are covered in sign-in.test.ts.
 */
import { randomBytes } from 'node:crypto'
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setup, url } from '@nuxt/test-utils/e2e'
import { beforeAll, describe, expect, it } from 'vitest'
import { createTestClient, type TestClient } from '../../testing'
import type { ResourcePage } from '../../shared/resources'
import { PROJECT_TABLE_SQL } from '../fixtures/organizations/server/database/schema'

const webDir = fileURLToPath(new URL('../../../../apps/web', import.meta.url))
const fixtureLayer = fileURLToPath(new URL('../fixtures/organizations', import.meta.url))

// The app's migrations plus one for the fixture layer's table.
const migrations = mkdtempSync(join(tmpdir(), 'knit-e2e-org-migrations-'))
cpSync(join(webDir, 'server/database/migrations'), migrations, { recursive: true })
const journalFile = join(migrations, 'meta/_journal.json')
const journal = JSON.parse(readFileSync(journalFile, 'utf8')) as { entries: { idx: number, version: string, when: number, tag: string, breakpoints: boolean }[] }
const last = journal.entries.at(-1)!
journal.entries.push({ idx: last.idx + 1, version: last.version, when: last.when + 1, tag: '9000_orgfix_project', breakpoints: true })
writeFileSync(journalFile, JSON.stringify(journal, null, 2))
writeFileSync(join(migrations, '9000_orgfix_project.sql'), PROJECT_TABLE_SQL)

Object.assign(process.env, {
  NUXT_KNIT_DATA_DIR: 'memory://',
  NUXT_KNIT_AUTO_MIGRATE: 'always',
  NUXT_KNIT_ALLOW_SETUP: 'always',
  NUXT_KNIT_MIGRATIONS_DIR: migrations,
  NUXT_BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
  NUXT_BETTER_AUTH_RATE_LIMIT: 'false',
  NUXT_KNIT_STORAGE_DIR: mkdtempSync(join(tmpdir(), 'knit-e2e-uploads-')),
  NUXT_MAIL_MAILER: 'memory',
  NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED: 'true',
})

await setup({
  rootDir: webDir,
  server: true,
  browser: false,
  nuxtConfig: { extends: [fixtureLayer] },
})

const ROOT = { name: 'Root', email: 'root@example.com', password: 'correct-horse-battery' }
const PASSWORD = 'member-password-1'

interface Organization { id: string, name: string, slug: string }
interface Project { id: number, name: string, organizationId: string }
interface Mail { to: string[], subject: string, text: string, html: string }
interface ErrorBody { message?: string, statusMessage?: string, data?: { code?: string } }

describe('organizations', () => {
  /** The server's URL, read while the test context is available (it is cleared after each test). */
  let base = ''
  let root: TestClient
  let ada: TestClient
  let grace: TestClient
  let bob: TestClient
  let acme: Organization
  let bobco: Organization
  let invitationId = ''
  let rocket: Project
  let secret: Project

  async function member(name: string, email: string): Promise<TestClient> {
    const client = createTestClient(base)
    expect((await client.post('/api/auth/sign-up/email', { name, email, password: PASSWORD })).status).toBe(200)
    await client.signIn(email, PASSWORD)
    return client
  }

  async function userId(email: string): Promise<string> {
    const [found] = (await root.get<{ id: string }[]>(`/api/_knit/auth/users?q=${email}`)).data
    return found!.id
  }

  async function names(client: TestClient): Promise<string[]> {
    return (await client.get<ResourcePage<Project>>('/api/r/projects')).data.items.map(p => p.name).sort()
  }

  beforeAll(async () => {
    base = url('/')
    root = createTestClient(base)
    expect((await root.post('/api/_knit/setup', ROOT)).status).toBe(201)
    await root.signIn(ROOT.email, ROOT.password)
    ada = await member('Ada', 'ada@example.com')
    grace = await member('Grace', 'grace@example.com')
    bob = await member('Bob', 'bob@example.com')
  })

  it('reports organizations in the sign-in options', async () => {
    expect((await ada.get<{ organizations: boolean }>('/api/_knit/auth/options')).data.organizations).toBe(true)
  })

  it('creates an organization, with its creator as owner and the organization active', async () => {
    const created = await ada.post<Organization>('/api/auth/organization/create', { name: 'Acme', slug: 'acme' })
    expect(created.status).toBe(200)
    acme = created.data
    const full = await ada.get<{ members: { role: string, user: { email: string } }[] }>(`/api/auth/organization/get-full-organization?organizationId=${acme.id}`)
    expect(full.data.members).toEqual([expect.objectContaining({ role: 'owner', user: expect.objectContaining({ email: 'ada@example.com' }) })])
    const actor = await ada.get<{ organization: { id: string, role: string } | null }>('/api/_orgfix/projects')
    expect(actor.data.organization).toEqual({ id: acme.id, role: 'owner' })
    expect((await ada.post('/api/auth/organization/create', { name: 'Acme again', slug: 'acme' })).status).toBe(400)
  })

  it('emails an invitation that links to /accounts/invitations/<id>', async () => {
    const res = await ada.post<{ id: string }>('/api/auth/organization/invite-member', { email: 'grace@example.com', role: 'member', organizationId: acme.id })
    expect(res.status).toBe(200)
    invitationId = res.data.id
    const outbox = (await ada.get<Mail[]>('/api/_orgfix/outbox')).data
    const mail = outbox.filter(m => m.to.includes('grace@example.com')).at(-1)
    expect(mail?.subject).toBe('Ada invited you to Acme on Knit')
    expect(mail?.text).toContain(`/accounts/invitations/${invitationId}`)
    expect(mail?.html).toContain(`/accounts/invitations/${invitationId}`)
  })

  it('sends signed-out visitors of the invitation page to sign in and back', async () => {
    const res = await createTestClient(base).get(`/accounts/invitations/${invitationId}`)
    expect(res.status).toBe(302)
    expect(new URL(res.headers.get('location') ?? '', base).searchParams.get('redirect')).toBe(`/accounts/invitations/${invitationId}`)
    expect(res.headers.get('location')).toMatch(/^\/accounts\/login\?/)
  })

  it('lets only the invited user see and accept the invitation', async () => {
    expect((await bob.get(`/api/auth/organization/get-invitation?id=${invitationId}`)).status).toBe(403)
    expect((await bob.post('/api/auth/organization/accept-invitation', { invitationId })).status).toBe(403)
    const seen = await grace.get<{ organizationName: string, inviterEmail: string, role: string }>(`/api/auth/organization/get-invitation?id=${invitationId}`)
    expect(seen.data).toMatchObject({ organizationName: 'Acme', inviterEmail: 'ada@example.com', role: 'member' })
    expect((await grace.get(`/accounts/invitations/${invitationId}`)).status).toBe(200)
    expect((await grace.post('/api/auth/organization/accept-invitation', { invitationId })).status).toBe(200)
    // Accepting makes the organization active.
    expect((await grace.get<{ organization: unknown }>('/api/_orgfix/projects')).data.organization).toEqual({ id: acme.id, role: 'member' })
  })

  it('scopes rows to the active organization: resources, useModel().as() and the admin', async () => {
    const created = await ada.post<Project>('/api/r/projects', { name: 'Rocket' })
    expect(created.status).toBe(201)
    rocket = created.data
    expect(rocket.organizationId).toBe(acme.id)

    bobco = (await bob.post<Organization>('/api/auth/organization/create', { name: 'Bobco', slug: 'bobco' })).data
    secret = (await bob.post<Project>('/api/r/projects', { name: 'Bob secret' })).data
    expect(secret.organizationId).toBe(bobco.id)

    expect(await names(grace)).toEqual(['Rocket'])
    expect(await names(bob)).toEqual(['Bob secret'])
    expect((await bob.get(`/api/r/projects/${rocket.id}`)).status).toBe(404)
    expect((await bob.patch(`/api/r/projects/${rocket.id}`, { name: 'Mine now' })).status).toBe(404)
    expect((await grace.get<{ names: string[] }>('/api/_orgfix/projects')).data.names).toEqual(['Rocket'])
    expect((await bob.get<{ names: string[] }>('/api/_orgfix/projects')).data.names).toEqual(['Bob secret'])

    // Staff with the model permissions see the same scope in the admin, and can't put a row elsewhere.
    const perms = (await root.get<{ id: number, perm: string }[]>('/api/_knit/auth/permissions')).data
    const group = await root.post<{ id: number }>('/api/_knit/auth/groups', { name: 'Project editors' })
    const wanted = ['orgfix.view_project', 'orgfix.add_project', 'orgfix.change_project', 'orgfix.delete_project']
    await root.put(`/api/_knit/auth/groups/${group.data.id}`, { permissionIds: perms.filter(p => wanted.includes(p.perm)).map(p => p.id) })
    await root.put(`/api/_knit/auth/users/${await userId('grace@example.com')}`, { staff: true, groupIds: [group.data.id] })
    const list = await grace.get<{ items: { name: string }[] }>('/api/_admin/projects')
    expect(list.data.items.map(p => p.name)).toEqual(['Rocket'])
    expect((await grace.get(`/api/_admin/projects/${secret.id}`)).status).toBe(404)
    expect((await grace.post('/api/_admin/projects', { name: 'Smuggled', organizationId: bobco.id })).status).toBe(403)
    expect((await grace.patch(`/api/_admin/projects/${rocket.id}`, { organizationId: bobco.id })).status).toBe(403)
    const own = await grace.post<Project>('/api/_admin/projects', { name: 'Grace plans' })
    expect(own.status).toBe(201)
    expect(own.data.organizationId).toBe(acme.id)

    // A superuser sees every organization's rows.
    expect((await root.get<{ items: { name: string }[] }>('/api/_admin/projects')).data.items.map(p => p.name).sort()).toEqual(['Bob secret', 'Grace plans', 'Rocket'])
  })

  it('applies role rules: members may not delete, owners and admins may', async () => {
    const plans = (await grace.get<ResourcePage<Project>>('/api/r/projects')).data.items.find(p => p.name === 'Grace plans')!
    expect((await grace.delete(`/api/r/projects/${plans.id}`)).status).toBe(403)
    // Members can't change roles; the owner can.
    const full = await ada.get<{ members: { id: string, user: { email: string } }[] }>(`/api/auth/organization/get-full-organization?organizationId=${acme.id}`)
    const graceMember = full.data.members.find(m => m.user.email === 'grace@example.com')!
    expect((await grace.post('/api/auth/organization/update-member-role', { memberId: graceMember.id, role: 'admin', organizationId: acme.id })).status).toBe(403)
    expect((await ada.post('/api/auth/organization/update-member-role', { memberId: graceMember.id, role: 'admin', organizationId: acme.id })).status).toBe(200)
    expect((await grace.get<{ organization: unknown }>('/api/_orgfix/projects')).data.organization).toEqual({ id: acme.id, role: 'admin' })
    expect((await grace.delete(`/api/r/projects/${plans.id}`)).status).toBe(204)
  })

  it('switches the active organization, and refuses one the user is not a member of', async () => {
    await ada.post('/api/auth/organization/create', { name: 'Labs', slug: 'labs' })
    expect(await names(ada)).toEqual([])
    await ada.switchOrganization(acme.id)
    expect(await names(ada)).toEqual(['Rocket'])
    await expect(ada.switchOrganization(bobco.id)).rejects.toThrow(/KNIT_E1910|switchOrganization failed \(403\)/)
    await ada.switchOrganization(null)
    expect(await names(ada)).toEqual([])
    expect((await ada.get<{ organization: unknown }>('/api/_orgfix/projects')).data.organization).toBeNull()
  })

  it('forgets the organization of a removed member', async () => {
    await bob.post('/api/auth/organization/invite-member', { email: 'grace@example.com', role: 'member', organizationId: bobco.id })
    const [invite] = (await bob.get<{ id: string, email: string, status: string }[]>(`/api/auth/organization/list-invitations?organizationId=${bobco.id}`)).data.filter(i => i.status === 'pending')
    expect((await grace.post('/api/auth/organization/accept-invitation', { invitationId: invite!.id })).status).toBe(200)
    expect(await names(grace)).toEqual(['Bob secret'])
    expect((await bob.post('/api/auth/organization/remove-member', { memberIdOrEmail: 'grace@example.com', organizationId: bobco.id })).status).toBe(200)
    // The session still names Bobco, but Grace is no longer a member: no organization, no rows.
    expect((await grace.get<{ organization: unknown }>('/api/_orgfix/projects')).data.organization).toBeNull()
    expect(await names(grace)).toEqual([])
  })

  it('shows organizations in the admin and a user\'s memberships on their screen', async () => {
    const index = await root.get<{ groups: { name: string, models: { slug: string }[] }[] }>('/api/_admin')
    const auth = index.data.groups.find(g => g.name === 'Authentication')
    expect(auth?.models.map(m => m.slug)).toEqual(expect.arrayContaining(['organizations', 'members', 'invitations']))
    const detail = await root.get<{ memberships: { organizationName: string, role: string }[] }>(`/api/_knit/auth/users/${await userId('ada@example.com')}`)
    expect(detail.data.memberships.map(m => `${m.organizationName}:${m.role}`)).toEqual(['Acme:owner', 'Labs:owner'])
  })

  it('lets an owner delete the organization, with its rows', async () => {
    expect((await grace.post('/api/auth/organization/delete', { organizationId: acme.id })).status).toBe(403)
    const res = await ada.post<ErrorBody>('/api/auth/organization/delete', { organizationId: acme.id })
    expect(res.status).toBe(200)
    expect((await root.get<{ items: { name: string }[] }>('/api/_admin/projects')).data.items.map(p => p.name)).toEqual(['Bob secret'])
  })
})
