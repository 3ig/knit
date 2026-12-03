/**
 * Organizations: resolving the active organization, the policy helpers (`inActiveOrganization`,
 * `hasOrganizationRole`, `assignOrganization`) on a real database, the contexts that carry
 * `organization`, and the invitation email.
 */
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { NO_ACCESS } from '../../shared/auth'
import { memberHasRole, organizationSlug } from '../../shared/organizations'
import { member, organization, user } from '../../server/database/schema'
import { defineEndpoint, runEndpoint } from '../../server/lib/endpoints'
import { invitationEmail, invitationEmailLocale } from '../../server/lib/mail/templates'
import { defineModelMeta, DoesNotExistError, getModelMeta, hasOrganizationRole, inActiveOrganization, PermissionDeniedError, policyContext, setModelDatabase, useModel, type ModelActor, type NewRow } from '../../server/lib/models'
import { activeOrganizationIdOf, resolveActorOrganization } from '../../server/lib/organizations'
import { createChannelContext } from '../../server/lib/realtime'
import { createAuth, type AuthSession } from '../../server/lib/auth'
import { createTestDatabase, type TestDatabase } from '../../testing'
import { PROJECT_TABLE_SQL, project } from '../fixtures/organizations/server/database/schema'
import { schema as baseSchema } from './fixtures'

const schema = { ...baseSchema, project }
let t: TestDatabase<typeof schema>

const access = { isSuperuser: false, isStaff: false, permissions: [] }
const actor = (id: string, org: { id: string, role: string } | null): ModelActor => ({ user: { id }, access, organization: org })
const ada = actor('ada', { id: 'acme', role: 'owner' })
const bobInAcme = actor('bob', { id: 'acme', role: 'member' })
const bobInBobco = actor('bob', { id: 'bobco', role: 'owner' })
const nobody = actor('carol', null)
const root: ModelActor = { user: { id: 'root' }, access: { isSuperuser: true, isStaff: true, permissions: [] } }
/** Creates a project as `who` (a plain service without one); `organizationId` may be left out, as `assignOrganization` fills it. */
const create = (who: ModelActor | null, values: Partial<NewRow<typeof project>>) =>
  (who ? useModel(project).as(who) : useModel(project)).create(values as NewRow<typeof project>)

beforeAll(async () => {
  t = await createTestDatabase({ schema })
  await t.db.execute(sql.raw(PROJECT_TABLE_SQL))
  setModelDatabase(t.db)
  for (const id of ['ada', 'bob', 'carol', 'root']) await t.db.insert(user).values({ id, name: id, email: `${id}@example.com` })
  await t.db.insert(organization).values([{ id: 'acme', name: 'Acme', slug: 'acme' }, { id: 'bobco', name: 'Bobco', slug: 'bobco' }])
  await t.db.insert(member).values([
    { organizationId: 'acme', userId: 'ada', role: 'owner' },
    { organizationId: 'acme', userId: 'bob', role: 'member' },
    { organizationId: 'bobco', userId: 'bob', role: 'owner' },
  ])
})
afterAll(async () => {
  setModelDatabase(undefined)
  await t.close()
})

describe('the active organization', () => {
  it('resolves to the membership, or null without one', async () => {
    expect(await resolveActorOrganization(t.db, 'ada', 'acme')).toEqual({ id: 'acme', role: 'owner' })
    expect(await resolveActorOrganization(t.db, 'bob', 'acme')).toEqual({ id: 'acme', role: 'member' })
    expect(await resolveActorOrganization(t.db, 'ada', 'bobco')).toBeNull()
    expect(await resolveActorOrganization(t.db, 'ada', null)).toBeNull()
    expect(await resolveActorOrganization(t.db, null, 'acme')).toBeNull()
  })

  it('is read from the session row', () => {
    expect(activeOrganizationIdOf({ session: { activeOrganizationId: 'acme' } })).toBe('acme')
    expect(activeOrganizationIdOf({ session: { activeOrganizationId: null } })).toBeNull()
    expect(activeOrganizationIdOf({ session: {} })).toBeNull()
    expect(activeOrganizationIdOf(null)).toBeNull()
  })

  it('reaches policies, endpoints and realtime channels', async () => {
    expect(policyContext(ada).organization).toEqual({ id: 'acme', role: 'owner' })
    expect(policyContext({ user: null, access: NO_ACCESS }).organization).toBeNull()
    const session = { user: { id: 'ada', banned: false }, session: {}, access } as unknown as AuthSession
    expect(createChannelContext('c', {}, session, { path: '/', headers: new Headers() }, { id: 'acme', role: 'owner' }).organization).toEqual({ id: 'acme', role: 'owner' })
    expect(createChannelContext('c', {}, null, { path: '/', headers: new Headers() }, { id: 'acme', role: 'owner' }).organization).toBeNull()
    const echo = defineEndpoint({ permission: 'authenticated', handler: ({ organization, actor }) => ({ organization, actorOrganization: actor.organization }) })
    const result = await runEndpoint(echo, { event: { path: '/', headers: new Headers() } as never, session, organization: { id: 'acme', role: 'owner' }, db: t.db as never })
    expect(result).toEqual({ organization: { id: 'acme', role: 'owner' }, actorOrganization: { id: 'acme', role: 'owner' } })
  })
})

describe('organization policy helpers', () => {
  it('inActiveOrganization filters by the active organization, and matches nothing without one', () => {
    const scope = inActiveOrganization<typeof project>('organizationId')
    expect(scope(policyContext(ada))).toEqual({ organizationId: 'acme' })
    expect(scope(policyContext(nobody))).toEqual({ organizationId: undefined })
  })

  it('hasOrganizationRole checks the role in the active organization, comma-separated roles too', () => {
    const rule = hasOrganizationRole<typeof project>('owner', 'admin')
    expect(rule(policyContext(ada))).toBe(true)
    expect(rule(policyContext(bobInAcme))).toBe(false)
    expect(rule(policyContext(actor('bob', { id: 'acme', role: 'member, admin' })))).toBe(true)
    expect(rule(policyContext(nobody))).toBe(false)
    expect(memberHasRole('member,owner', 'owner')).toBe(true)
    expect(memberHasRole(null, 'owner')).toBe(false)
  })

  it('puts new rows in the active organization and scopes reads to it', async () => {
    const rocket = await create(ada, { name: 'Rocket' })
    expect(rocket).toMatchObject({ organizationId: 'acme', ownerId: 'ada' })
    const secret = await create(bobInBobco, { name: 'Secret' })
    expect(secret.organizationId).toBe('bobco')

    expect((await useModel(project).as(bobInAcme).find()).map(p => p.name)).toEqual(['Rocket'])
    expect((await useModel(project).as(bobInBobco).find()).map(p => p.name)).toEqual(['Secret'])
    await expect(useModel(project).as(bobInBobco).get(rocket.id)).rejects.toBeInstanceOf(DoesNotExistError)
    expect(await useModel(project).as(nobody).find()).toEqual([])
    expect(await useModel(project).as(nobody).count()).toBe(0)
    // Superusers and plain services see every organization's rows.
    expect(await useModel(project).as(root).count()).toBe(2)
    expect(await useModel(project).count()).toBe(2)
  })

  it('refuses rows in, or moved to, another organization (but not for superusers or plain services)', async () => {
    await expect(create(ada, { name: 'Smuggled', organizationId: 'bobco' })).rejects.toBeInstanceOf(PermissionDeniedError)
    const mine = await create(ada, { name: 'Mine', organizationId: 'acme' })
    await expect(useModel(project).as(ada).update(mine.id, { organizationId: 'bobco' })).rejects.toMatchObject({ statusCode: 403 })
    expect((await useModel(project).get(mine.id)).organizationId).toBe('acme')
    expect((await create(root, { name: 'By root', organizationId: 'bobco' })).organizationId).toBe('bobco')
    expect((await create(null, { name: 'By a task', organizationId: 'bobco' })).organizationId).toBe('bobco')
    // Without an active organization there is nothing to put the row in.
    await expect(Promise.resolve().then(() => create(nobody, { name: 'Homeless' }))).rejects.toMatchObject({ statusCode: 422 })
  })

  it('refuses another organization through assignOrganization alone, without a scope', async () => {
    const original = getModelMeta(project)
    defineModelMeta(project, { ...original, policy: { assignOrganization: 'organizationId' } })
    try {
      await expect(create(ada, { name: 'Elsewhere', organizationId: 'bobco' })).rejects.toBeInstanceOf(PermissionDeniedError)
      const row = await create(ada, { name: 'Here' })
      expect(row.organizationId).toBe('acme')
      await expect(useModel(project).as(ada).update(row.id, { organizationId: 'bobco' })).rejects.toBeInstanceOf(PermissionDeniedError)
      // Without a scope, other organizations' rows are visible: pair it with inActiveOrganization().
      expect(await useModel(project).as(bobInBobco).count({ id: row.id })).toBe(1)
    }
    finally {
      defineModelMeta(project, original)
    }
  })

  it('applies role rules: members may not delete, owners may', async () => {
    const row = await create(bobInAcme, { name: 'Doomed' })
    await expect(useModel(project).as(bobInAcme).delete(row.id)).rejects.toBeInstanceOf(PermissionDeniedError)
    await useModel(project).as(ada).delete(row.id)
    expect(await useModel(project).count({ id: row.id })).toBe(0)
  })
})

describe('the invitation email', () => {
  const props = { name: 'grace@example.com', inviter: 'Ada <3', organization: 'Acme & Co', role: 'member', url: 'https://example.com/accounts/invitations/abc', siteName: 'Knit' }

  it('links to the invitation in English by default, escaping the HTML', () => {
    const mail = invitationEmail.render(props)
    expect(mail.subject).toBe('Ada <3 invited you to Acme & Co on Knit')
    expect(mail.text).toContain('https://example.com/accounts/invitations/abc')
    expect(mail.html).toContain('Acme &amp; Co')
    expect(mail.html).toContain('Ada &lt;3')
    expect(mail.html).not.toContain('Ada <3')
  })

  it('speaks German and Spanish', () => {
    expect(invitationEmail.render({ ...props, locale: 'de' }).subject).toBe('Ada <3 hat dich zu Acme & Co auf Knit eingeladen')
    expect(invitationEmail.render({ ...props, locale: 'es' }).text).toContain('te ha invitado')
    expect(invitationEmail.render({ ...props, locale: 'de' }).text).toContain('als Mitglied beizutreten')
  })

  it('takes the language from the knit_locale cookie, then Accept-Language', () => {
    expect(invitationEmailLocale('a=1; knit_locale=de', 'es')).toBe('de')
    expect(invitationEmailLocale(null, 'fr-FR, es;q=0.8')).toBe('es')
    expect(invitationEmailLocale('knit_locale=fr', 'pt')).toBe('en')
    expect(invitationEmailLocale(undefined, undefined)).toBe('en')
  })

  it('does not fail on a knit_locale cookie that is not valid percent-encoding', () => {
    expect(invitationEmailLocale('knit_locale=%E0', 'de')).toBe('de')
    expect(invitationEmailLocale('knit_locale=%', undefined)).toBe('en')
    expect(invitationEmailLocale('knit_locale=es%', 'de')).toBe('de')
    expect(invitationEmailLocale('knit_locale=d%65', 'es')).toBe('de')
  })
})

describe('organization options given to BetterAuth', () => {
  it('limits how fast invitations (each one an email) can be sent, and always makes the creator the owner', async () => {
    const t = await createTestDatabase({ schema: baseSchema })
    try {
      const auth = createAuth({ db: t.db, secret: 'x'.repeat(32) })
      expect(auth.options.rateLimit.customRules['/organization/invite-member']).toEqual({ window: 60, max: 10 })
      const plugin = auth.options.plugins.find(p => p.id === 'organization') as { options?: { creatorRole?: string } } | undefined
      expect(plugin?.options?.creatorRole).toBe('owner')
    }
    finally {
      await t.close()
    }
  })
})

describe('organization slugs', () => {
  it('are lowercase words joined by dashes', () => {
    expect(organizationSlug('Acme Inc.')).toBe('acme-inc')
    expect(organizationSlug('  Café Ünïcode  ')).toBe('cafe-unicode')
  })
})
