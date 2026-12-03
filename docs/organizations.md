# Organizations

Organizations let users work together on shared data: a team, a company, a customer account. A user creates an organization, invites others by email, and switches between the organizations they belong to. The organization they have switched to is the **active organization**, and a model's policy can show each user only the rows of that organization.

Organizations are off by default. They are built on BetterAuth's organization plugin, so the HTTP API under `/api/auth/organization/*` is BetterAuth's.

## Turn it on

```bash
# apps/web/.env
NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED=true
```

Restart the server. The tables (`auth_organization`, `auth_member`, `auth_invitation` and the session's `active_organization_id`) exist whether the feature is on or off, so there is no migration to run when you turn it on.

While it is off, every route under `/api/auth/organization/*` answers `404` ([`KNIT_E1909`](errors/KNIT_E1909.md)), the pages answer `404`, the account menu has no switcher, the admin dashboard leaves the three models out, and `ctx.organization` is always `null`.

## Settings

All in group **Sign-in** of [Configuration](configuration.md):

| Variable | Default | What it does |
| --- | --- | --- |
| `NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED` | `false` | Turns organizations on. |
| `NUXT_KNIT_AUTH_ORGANIZATIONS_ALLOW_USER_TO_CREATE` | `true` | Every signed-in user may create organizations. With `false`, only superusers can (from the admin, or with `auth.api.createOrganization` on the server). |
| `NUXT_KNIT_AUTH_ORGANIZATIONS_CREATOR_ROLE` | `owner` | The creator's role in a new organization. Only `owner` is accepted. `admin` was a choice in 0.8.0 and is now a configuration error: the creator could not delete the organization, and its admins could make members owners. |
| `NUXT_KNIT_AUTH_ORGANIZATIONS_INVITATION_EXPIRES_IN` | `172800` (48 hours) | How long an invitation link works, in seconds. |
| `NUXT_KNIT_AUTH_ORGANIZATIONS_MEMBERSHIP_LIMIT` | `100` | The most members one organization may have. |

## Pages

| Page | Purpose |
| --- | --- |
| `/accounts/organizations` | The user's organizations: make one active, create one (the creator becomes its owner, and it becomes active) |
| `/accounts/organizations/<id>` | Members with their roles. Owners and admins invite people, change roles and remove members; anyone can leave; owners can delete the organization |
| `/accounts/invitations/<id>` | The link in the invitation email: accept or decline. Signed-out visitors go to `/accounts/login` (or sign up from there) and come back |

`/accounts/profile` links to the organizations page, and the admin's account menu (bottom of the sidebar) has a switcher for the active organization.

In your own pages, `useOrganization()` is a thin layer over BetterAuth's organization client:

```vue
<script setup lang="ts">
const { organizations, activeOrganizationId, refresh, setActive } = useOrganization()
await refresh()
</script>

<template>
  <USelect
    :model-value="activeOrganizationId ?? undefined"
    :items="organizations"
    value-key="id"
    label-key="name"
    @update:model-value="setActive"
  />
</template>
```

It returns `organizations`, `activeOrganizationId`, `activeOrganization`, `refresh()`, `setActive(id)`, `create(name, slug)`, `getFull(id)` (members and invitations), `invite(id, email, role)`, `cancelInvitation(id)`, `updateMemberRole(id, memberId, role)`, `removeMember(id, memberIdOrEmail)`, `leave(id)`, `remove(id)`, `getInvitation(id)`, `accept(id)` and `decline(id)`. Actions return BetterAuth's `{ data, error }`. For anything else, `useAuth().client.organization` is the full client. `useSignInOptions()` reports `organizations: true` while the feature is on.

## Scope a model to the active organization

Give the model a column for its organization, then a policy. This "projects" model belongs to organizations:

```ts [layers/work/server/database/schema.ts]
import { pgTable, serial, text, timestamp, varchar } from 'drizzle-orm/pg-core'
import { organization, user } from '@knit-framework/core/schema'
import { defineModelMeta, hasOrganizationRole, inActiveOrganization, isRowOwner } from '@knit-framework/core/models'

export const project = pgTable('work_project', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 120 }).notNull(),
  organizationId: text('organization_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  ownerId: text('owner_id').references(() => user.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

defineModelMeta(project, {
  policy: {
    // Only the active organization's projects; none without an active organization.
    scope: inActiveOrganization('organizationId'),
    // A new project lands in the active organization, and can't be put in another one.
    assignOrganization: 'organizationId',
    assignOwner: 'ownerId',
    // The creator changes their projects; the organization's owners and admins change and delete any.
    change: [isRowOwner('ownerId'), hasOrganizationRole('owner', 'admin')],
    delete: [isRowOwner('ownerId'), hasOrganizationRole('owner', 'admin')],
  },
})
```

`pnpm manage generate policy work project --organization` writes such a policy for a model that has the column. Then `pnpm manage makemigrations && pnpm manage migrate`, as for any schema change.

| From `@knit-framework/core/models` | What it does |
| --- | --- |
| `inActiveOrganization(field)` | A `scope`: rows whose `field` holds the active organization's id. Without an active organization it matches no rows |
| `hasOrganizationRole(...roles)` | A rule: the user has one of `roles` in the active organization |
| `assignOrganization: field` (policy option) | On create, sets an empty `field` to the active organization. Anyone but a superuser may only create rows in, or move rows to, the active organization (403 otherwise) |
| `ctx.organization` | In every rule and scope: `{ id, role }` of the active organization, or `null` |

The policy applies wherever row-level permissions do ([Row-level permissions](permissions.md#where-it-applies)): the admin, resources, realtime broadcasts and `useModel(table).as(actor)`. A user who switches organizations sees the other organization's rows on the next request. Superusers see every organization's rows. Plain `useModel(table)` (tasks, commands, seeds) is not restricted.

Model permissions still decide first: to use the admin, staff need `work.view_project` and the rest, and the policy then narrows them to their organization. A resource with `permissions: { list: 'authenticated', … }` serves organization members without making them staff.

**In your own server code**, `requestActor(event)` carries the organization, and `requestOrganization(event)` returns it alone:

```ts [layers/work/server/api/work/projects.post.ts]
import { useModel } from '#imports'
import { project } from '../../database/schema'

export default defineEventHandler(async (event) => {
  const actor = await requestActor(event)    // { user, access, organization: { id, role } | null }
  if (!actor.organization) throw createError({ statusCode: 400, statusMessage: 'Choose an organization first' })
  const { name } = await readBody<{ name: string }>(event)
  return useModel(project).as(actor).create({ name, organizationId: actor.organization.id })
})
```

The column is required, so typed code passes `organizationId` itself (`assignOrganization` fills it for forms, resources and the admin, which leave it empty). The organization is also `ctx.organization` in [`defineEndpoint`](endpoints.md) handlers (and on `ctx.actor`), in resource contexts and in realtime channel rules (`ChannelContext.organization`).

The active organization is checked against the membership on every request: a member who was removed keeps the organization on their session, but `ctx.organization` is `null` and the scope matches nothing. An open realtime connection (SSE or WebSocket) is not a new request: it re-reads the session and the membership about once a minute, so realtime access to the organization's channels and rows ends within about a minute of losing the membership.

## Roles

Each member has a role in each organization:

| Role | May |
| --- | --- |
| `owner` | Everything, including deleting the organization and making others owners |
| `admin` | Invite people, withdraw invitations, change roles (not to owner) and remove members |
| `member` | See the organization and its members; leave |

BetterAuth enforces these on its routes. In your policies, `hasOrganizationRole('owner', 'admin')` and `ctx.organization?.role` use the same roles. A member can hold several (`member,admin`); the helpers check each.

Organization roles are separate from Knit's permissions: being an organization's owner doesn't make anyone staff, and staff permissions don't make anyone a member.

## Invitations and email

Inviting someone (from `/accounts/organizations/<id>`, or `POST /api/auth/organization/invite-member`) creates an invitation and emails a link to `<site>/accounts/invitations/<id>`. Set `NUXT_BETTER_AUTH_URL` in production so the link has your public address. The email is written in English, German or Spanish, after the inviter's language (the `knit_locale` cookie, then `Accept-Language`). The template is `invitationEmail` from `@knit-framework/core/mail/templates`; see [Email](email.md) for the mailers.

Only the invited address can see and accept the invitation: the person signs in, or signs up, with that email. Accepting makes the organization active. Inviting the same address again replaces the pending invitation. Invitations are rate limited with the other auth routes (`NUXT_BETTER_AUTH_RATE_LIMIT`): 10 per minute from one client, since each one sends an email.

## Admin

Under **Authentication**, the admin lists **Organizations** (with their members inline), **Members** and **Invitations**, while organizations are on. A user's organizations and roles show on `/admin/auth/users/<id>`. Superusers can create organizations and add members there directly; invitations are sent from the organization's page, which emails the link.

## Testing

Turn the feature on in the environment before the test server starts, and use `switchOrganization(id)` on a test client:

```ts
import { setup, url } from '@nuxt/test-utils/e2e'
import { createTestClient } from '@knit-framework/core/testing'

process.env.NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED = 'true'
process.env.NUXT_MAIL_MAILER = 'memory'
await setup({ rootDir: fileURLToPath(new URL('..', import.meta.url)), server: true })

it('shows each organization only its projects', async () => {
  const ada = createTestClient(url('/'))
  await ada.post('/api/auth/sign-up/email', { name: 'Ada', email: 'ada@example.com', password: 'correct-horse-battery' })
  const { data: acme } = await ada.post<{ id: string }>('/api/auth/organization/create', { name: 'Acme', slug: 'acme' })
  await ada.post('/api/r/projects', { name: 'Rocket' })          // lands in Acme, the active organization
  await ada.post('/api/auth/organization/create', { name: 'Labs', slug: 'labs' })
  expect((await ada.get('/api/r/projects')).data.items).toEqual([])
  await ada.switchOrganization(acme.id)
  expect((await ada.get('/api/r/projects')).data.items).toHaveLength(1)
})
```

`switchOrganization(null)` clears the active organization; a failure throws [`KNIT_E1910`](errors/KNIT_E1910.md). For a unit test, pass the organization on the actor: `useModel(project).as({ user: { id: 'ada' }, access, organization: { id: 'acme', role: 'owner' } })`.

## See also

- [Row-level permissions](permissions.md)
- [Auth & permissions](auth.md)
- [Email](email.md)
- [Testing](testing.md)
