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
import { BOARD_TABLES_SQL, PROJECT_TABLE_SQL } from '../fixtures/organizations/server/database/schema'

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
writeFileSync(join(migrations, '9000_orgfix_project.sql'), [PROJECT_TABLE_SQL, ...BOARD_TABLES_SQL].join('\n--> statement-breakpoint\n'))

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
    const wanted = ['orgfix.view_project', 'orgfix.add_project', 'orgfix.change_project', 'orgfix.delete_project', 'orgfix.view_board', 'orgfix.add_board', 'orgfix.change_board']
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

  it('checks the origin of a defineEndpoint() route under server/routes/ too (CSRF guard)', async () => {
    const path = '/_orgfix/touch'
    const send = (headers: Record<string, string>) => fetch(new URL(path, base), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cookie': ada.cookies, ...headers },
      body: '{}',
    })
    // The site's own page, and a client that sends neither header (curl, a server).
    const own = await send({ 'origin': new URL(base).origin, 'sec-fetch-site': 'same-origin' })
    expect(own.status).toBe(200)
    expect(await own.json()).toEqual({ touchedBy: 'ada@example.com' })
    expect((await send({})).status).toBe(200)
    // Another site's page riding on Ada's cookie.
    const crossSite = await send({ 'origin': 'https://evil.example', 'sec-fetch-site': 'cross-site' })
    expect(crossSite.status).toBe(403)
    expect((await crossSite.json() as ErrorBody).statusMessage).toBe('CSRF check failed')
    expect((await send({ origin: 'https://evil.example' })).status).toBe(403)
  })

  it('keeps many-to-many links to rows outside the user\'s scope when their form is saved, and refuses to add one', async () => {
    type Form = { manyToMany: Record<string, number[]> }
    const board = (await root.post<{ id: number }>('/api/_admin/boards', { name: 'Roadmap' })).data
    const relation = (await root.get<{ manyToMany: { name: string }[] }>('/api/_admin/boards/_meta')).data.manyToMany[0]!.name
    const linked = async (client: TestClient): Promise<number[]> => (await client.get<Form>(`/api/_admin/boards/${board.id}/_form`)).data.manyToMany[relation]!.slice().sort((a, b) => a - b)
    const select = (client: TestClient, ids: number[]) => client.put<{ data?: { issues?: { path: string }[] } }>(`/api/_admin/boards/${board.id}/_related`, { manyToMany: { [relation]: ids } })
    const check = (client: TestClient, ids: number[], id?: number) => client.post(`/api/_admin/boards/_validate_related${id === undefined ? '' : `?id=${id}`}`, { manyToMany: { [relation]: ids } })

    // A superuser links a project of each organization.
    expect((await select(root, [rocket.id, secret.id])).status).toBe(200)
    expect(await linked(root)).toEqual([rocket.id, secret.id].sort((a, b) => a - b))
    // Grace (staff, acting in Acme) sees only Acme's project on the board's form.
    expect(await linked(grace)).toEqual([rocket.id])

    // Saving the form as it is shown works, before and after the board itself is written, and keeps Bobco's link.
    expect((await check(grace, [rocket.id], board.id)).status).toBe(204)
    expect((await grace.patch(`/api/_admin/boards/${board.id}`, { name: 'Roadmap 2' })).status).toBe(200)
    expect((await select(grace, [rocket.id])).status).toBe(200)
    expect(await linked(root)).toEqual([rocket.id, secret.id].sort((a, b) => a - b))
    // Unticking her project removes that link only.
    expect((await select(grace, [])).status).toBe(200)
    expect(await linked(root)).toEqual([secret.id])

    // Adding a project she can't see is refused, by the check the form runs before it saves the board…
    const hidden = (await bob.post<Project>('/api/r/projects', { name: 'Bob other' })).data
    expect((await check(grace, [rocket.id, hidden.id], board.id)).status).toBe(422)
    expect((await check(grace, [secret.id])).status).toBe(422)
    // …and by the save itself, which then changes nothing.
    const refused = await select(grace, [rocket.id, hidden.id])
    expect(refused.status).toBe(422)
    expect(refused.data.data?.issues?.[0]?.path).toBe(`manyToMany.${relation}`)
    expect(await linked(root)).toEqual([secret.id])
    // A project of her own organization can be added.
    expect((await select(grace, [rocket.id])).status).toBe(200)
    expect(await linked(root)).toEqual([rocket.id, secret.id].sort((a, b) => a - b))
    expect((await bob.delete(`/api/r/projects/${hidden.id}`)).status).toBe(204)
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

  it('keeps what sign-in relies on when members and invitations are edited in the admin', async () => {
    type Issues = { data?: { issues?: { path: string, message: string }[] }, statusMessage?: string }
    const meta = await root.get<{ fields: { key: string, widget: string, enumValues?: string[], readonly: boolean }[], inlines: { name: string }[] }>('/api/_admin/members/_meta')
    expect(meta.data.fields.find(f => f.key === 'role')).toMatchObject({ widget: 'select', enumValues: ['owner', 'admin', 'member'] })

    // Bob is Bobco's only owner.
    const members = (await root.get<{ items: { id: string, organizationId: string, userId: string, role: string }[] }>('/api/_admin/members?perPage=200')).data.items
    const owner = members.find(m => m.organizationId === bobco.id && m.role === 'owner')!
    expect(members.filter(m => m.organizationId === bobco.id && m.role === 'owner')).toHaveLength(1)

    const demoted = await root.patch<Issues>(`/api/_admin/members/${owner.id}`, { role: 'member' })
    expect(demoted.status).toBe(422)
    expect(demoted.data.data?.issues).toEqual([{ path: 'role', message: expect.stringMatching(/only owner/) }])
    // Roles are compared as stored: `Owner` is not a role.
    expect((await root.patch(`/api/_admin/members/${owner.id}`, { role: 'Owner' })).status).toBe(422)
    const removed = await root.delete<Issues>(`/api/_admin/members/${owner.id}`)
    expect(removed.status).toBe(409)
    expect(removed.data.statusMessage).toMatch(/only owner/)
    expect((await root.delete('/api/_admin/members', { ids: [owner.id] })).status).toBe(409)

    // The same through the members inline on the organization's form.
    const inline = (await root.get<{ inlines: { name: string }[] }>('/api/_admin/organizations/_meta')).data.inlines[0]!.name
    const viaInline = await root.put<Issues>(`/api/_admin/organizations/${bobco.id}/_related`, { inlines: { [inline]: { rows: [{ pk: owner.id, values: { userId: owner.userId, role: 'member' } }], deleted: [] } } })
    expect(viaInline.status).toBe(422)
    expect(viaInline.data.data?.issues?.[0]?.path).toBe(`inlines.${inline}.0.role`)
    expect((await root.put(`/api/_admin/organizations/${bobco.id}/_related`, { inlines: { [inline]: { rows: [], deleted: [owner.id] } } })).status).toBe(409)
    expect((await root.get<{ role: string }>(`/api/_admin/members/${owner.id}`)).data.role).toBe('owner')
    // Bob still owns Bobco as far as sign-in is concerned.
    await bob.switchOrganization(bobco.id)
    expect((await bob.get<{ organization: unknown }>('/api/_orgfix/projects')).data.organization).toEqual({ id: bobco.id, role: 'owner' })

    // An invitation: who, where and as what are fixed; the status can only be canceled by hand.
    expect((await bob.post('/api/auth/organization/invite-member', { email: 'newcomer@example.com', role: 'member', organizationId: bobco.id })).status).toBe(200)
    const [invite] = (await root.get<{ items: { id: string, email: string }[] }>('/api/_admin/invitations?q=newcomer')).data.items
    const invitationMeta = await root.get<{ fields: { key: string, readonly: boolean }[] }>('/api/_admin/invitations/_meta')
    expect(invitationMeta.data.fields.filter(f => f.readonly).map(f => f.key)).toEqual(expect.arrayContaining(['email', 'role', 'organizationId']))
    await root.patch(`/api/_admin/invitations/${invite!.id}`, { email: 'someone-else@example.com', role: 'owner' })
    expect((await root.get(`/api/_admin/invitations/${invite!.id}`)).data).toMatchObject({ email: 'newcomer@example.com', role: 'member', status: 'pending' })
    const accepted = await root.patch<Issues>(`/api/_admin/invitations/${invite!.id}`, { status: 'accepted' })
    expect(accepted.status).toBe(422)
    expect(accepted.data.data?.issues?.[0]?.path).toBe('status')
    expect((await root.patch(`/api/_admin/invitations/${invite!.id}`, { status: 'canceled' })).status).toBe(200)
    expect((await root.get<{ status: string }>(`/api/_admin/invitations/${invite!.id}`)).data.status).toBe('canceled')
  })

  it('shows a small error in place of a dashboard card that throws, and the rest of the page', async () => {
    const page = await root.get<string>('/admin')
    expect(page.status).toBe(200)
    const html = String(page.data)
    // Both broken cards (one throws while rendering, one in setup) are replaced; the working card and the page render.
    expect(html.match(/data-admin-extension-error/g)).toHaveLength(2)
    expect(html).toContain('data-orgfix-fine')
    expect(html).toContain('Broken while rendering')
    // Production: a neutral line, not the error's message.
    expect(html).toContain('This part of the page could not be shown.')
    expect(html).not.toContain('orgfix render failure')
  })

  it('lets an owner delete the organization, with its rows', async () => {
    expect((await grace.post('/api/auth/organization/delete', { organizationId: acme.id })).status).toBe(403)
    const res = await ada.post<ErrorBody>('/api/auth/organization/delete', { organizationId: acme.id })
    expect(res.status).toBe(200)
    expect((await root.get<{ items: { name: string }[] }>('/api/_admin/projects')).data.items.map(p => p.name)).toEqual(['Bob secret'])
  })
})
