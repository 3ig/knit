import { eq, inArray } from 'drizzle-orm'
import { ADMIN_ROLE, adminModelAccess, hasRole } from './shared/auth'
import { AdminActionError, getAdminModels, registerAdminModel, registerAdminPage, tabularInline } from './server/lib/admin'
import { adminShowsHistoryFields } from './server/lib/admin/log'
import { defineModelMeta, getModelMeta, policyApplies, signals } from './server/lib/models'
import { assertNotLastOwner, cleanOrganizationInvitation, cleanOrganizationMember } from './server/lib/organizations'
import { ORGANIZATION_ROLES } from './shared/organizations'
import { revokeApiToken } from './server/lib/api-tokens'
import { adminLogEntry, apiToken, authGroup, invitation, knitHistory, knitTask, member, organization, passkey, session, twoFactor, user } from './server/database/schema'

// Only superusers manage superusers. Staff who may change users (`auth.change_user`) can't edit a
// superuser, make anyone one, or act on one (reset two-factor, remove passkeys, sign out): the
// generic admin, its actions and `useModel(user).as(actor)` all apply this policy.
defineModelMeta(user, {
  policy: {
    change: ctx => !hasRole(ctx.row?.role ?? null, ADMIN_ROLE) && (ctx.values?.role === undefined || !hasRole(ctx.values.role ?? null, ADMIN_ROLE)),
    delete: ctx => !hasRole(ctx.row?.role ?? null, ADMIN_ROLE),
  },
})

// The admin history names the objects it changed. Staff see entries only for models they may view
// and that have no row-level policy for them (those entries show in each object's own history,
// which checks the row, and on the dashboard).
defineModelMeta(adminLogEntry, {
  policy: {
    scope: ctx => ({
      model: getAdminModels()
        .filter(model => adminModelAccess(ctx.access, model.tableName).view && !policyApplies(getModelMeta(model.table).policy, { user: ctx.user, access: ctx.access }))
        .map(model => model.slug),
    }),
  },
})

// The model change history carries field values: staff see entries only for the tables of models they
// may view and that have no row-level policy for them (those show on each object's history page).
// The admin has no hook to trim a row's `changes` as it is read, so the raw entries of a model whose
// registration hides a recorded field (`exclude`) are also kept to superusers: staff read that
// model's history on each object's history page, which leaves the hidden fields out.
defineModelMeta(knitHistory, {
  policy: {
    scope: ctx => ({
      table: getAdminModels()
        .filter(model => adminModelAccess(ctx.access, model.tableName).view
          && !policyApplies(getModelMeta(model.table).policy, { user: ctx.user, access: ctx.access })
          && adminShowsHistoryFields(model))
        .map(model => model.tableName),
    }),
  },
})

const isBanned = (row: { banned: boolean | null, banExpires: Date | null }): boolean =>
  Boolean(row.banned) && (!row.banExpires || new Date(row.banExpires).getTime() > Date.now())

// BetterAuth owns password hashing, so the generic form doesn't create users: "Add user" opens
// /admin/auth/users/new (server/api/_knit/auth/users/index.post.ts, BetterAuth's admin API), which
// works whatever the sign-up settings say. Account operations go through BetterAuth's admin API too.
registerAdminModel(user, {
  slug: 'users',
  icon: 'i-lucide-users',
  group: 'Authentication',
  label: 'User',
  listDisplay: ['email', 'name', 'role', 'banned', 'emailVerified', 'twoFactorEnabled', 'createdAt'],
  searchFields: ['email', 'name'],
  ordering: ['-createdAt'],
  displayField: 'email',
  // Two-factor is turned on by the user (and off with the "Reset two-factor" action).
  readonlyFields: ['id', 'twoFactorEnabled', 'createdAt', 'updatedAt'],
  listFilter: ['role', 'banned', 'emailVerified', 'twoFactorEnabled', 'createdAt'],
  dateHierarchy: 'createdAt',
  widgets: { banReason: 'textarea' },
  fieldsets: [
    { title: 'Account', fields: ['email', 'name', 'image', 'emailVerified', 'twoFactorEnabled'] },
    { title: 'Permissions', description: 'Roles decide what the user can do.', fields: ['role'] },
    { title: 'Ban', description: 'Prefer the Ban / Unban buttons, which also end active sessions.', fields: ['banned', 'banReason', 'banExpires'], collapsible: true, collapsed: true },
  ],
  help: {
    role: 'Comma-separated roles. `admin` = superuser (everything); `staff` = may enter this admin, limited by '
      + 'permissions. Assign groups and permissions at /admin/auth/users.',
    banned: 'Banned users cannot sign in.',
  },
  permissions: { create: false },
  addPage: '/admin/auth/users/new',
  actions: [
    {
      name: 'revoke-sessions',
      label: 'Sign out everywhere',
      icon: 'i-lucide-log-out',
      color: 'warning',
      confirm: 'End every active session of the selected users? They will have to sign in again.',
      async handler({ ids, db }) {
        const removed = await db.delete(session).where(inArray(session.userId, ids.map(String))).returning({ id: session.id })
        return { message: `Ended ${removed.length} session${removed.length === 1 ? '' : 's'}`, params: { count: removed.length } }
      },
    },
  ],
  objectActions: [
    {
      name: 'set-password',
      label: 'Set password',
      icon: 'i-lucide-key-round',
      inputs: [{ key: 'newPassword', label: 'New password', type: 'password', required: true, minLength: 8 }],
      async handler({ id, input, auth, headers }) {
        await auth.api.setUserPassword({ body: { userId: String(id), newPassword: String(input['newPassword']) }, headers })
        return { message: 'Password updated' }
      },
    },
    {
      name: 'ban',
      label: 'Ban',
      icon: 'i-lucide-ban',
      color: 'error',
      visible: row => !isBanned(row),
      inputs: [
        { key: 'reason', label: 'Reason', type: 'textarea', placeholder: 'Shown to the user when they try to sign in' },
        { key: 'expires', label: 'Ban until', type: 'datetime', help: 'Leave empty for a permanent ban.' },
      ],
      async handler({ id, input, auth, headers, user: actor }) {
        if (String(id) === actor.id) throw new AdminActionError('You cannot ban yourself.')
        const expires = input['expires'] instanceof Date ? input['expires'] : undefined
        if (expires && expires.getTime() <= Date.now()) throw new AdminActionError('“Ban until” must be in the future.')
        await auth.api.banUser({
          body: {
            userId: String(id),
            banReason: typeof input['reason'] === 'string' && input['reason'] ? input['reason'] : undefined,
            banExpiresIn: expires ? Math.round((expires.getTime() - Date.now()) / 1000) : undefined,
          },
          headers,
        })
        if (!expires) return { message: 'Banned permanently', key: 'donePermanent' }
        const until = `${expires.toISOString().slice(0, 16).replace('T', ' ')} UTC`
        return { message: `Banned until ${until}`, params: { until } }
      },
    },
    {
      name: 'unban',
      label: 'Unban',
      icon: 'i-lucide-shield-check',
      color: 'success',
      visible: row => isBanned(row),
      confirm: true,
      async handler({ id, auth, headers }) {
        await auth.api.unbanUser({ body: { userId: String(id) }, headers })
        return { message: 'Ban lifted' }
      },
    },
    {
      name: 'revoke-sessions',
      label: 'Sign out everywhere',
      icon: 'i-lucide-log-out',
      color: 'warning',
      confirm: 'End all of this user’s active sessions?',
      async handler({ id, auth, headers }) {
        await auth.api.revokeUserSessions({ body: { userId: String(id) }, headers })
        return { message: 'All sessions ended' }
      },
    },
    {
      name: 'reset-two-factor',
      label: 'Reset two-factor',
      icon: 'i-lucide-shield-off',
      color: 'warning',
      visible: row => Boolean(row.twoFactorEnabled),
      confirm: 'Turn off two-factor authentication for this user and delete their authenticator secret and backup codes? They can set it up again from their account.',
      async handler({ id, db }) {
        const userId = String(id)
        await db.delete(twoFactor).where(eq(twoFactor.userId, userId))
        await db.update(user).set({ twoFactorEnabled: false }).where(eq(user.id, userId))
        return { message: 'Two-factor authentication reset' }
      },
    },
    {
      name: 'remove-passkeys',
      label: 'Remove passkeys',
      icon: 'i-lucide-fingerprint',
      color: 'warning',
      confirm: 'Delete every passkey of this user? They will sign in with their password or a provider until they add a new one.',
      async handler({ id, db }) {
        const removed = await db.delete(passkey).where(eq(passkey.userId, String(id))).returning({ id: passkey.id })
        return { message: `Removed ${removed.length} passkey${removed.length === 1 ? '' : 's'}`, params: { count: removed.length } }
      },
    },
    {
      name: 'impersonate',
      label: 'Impersonate',
      icon: 'i-lucide-venetian-mask',
      color: 'primary',
      visible: row => !isBanned(row),
      confirm: 'Sign in as this user? You will leave the admin until you stop impersonating (from the banner on the site).',
      async handler({ id, auth, headers, responseHeaders, user: actor }) {
        if (String(id) === actor.id) throw new AdminActionError('You are already signed in as this user.')
        const result = await auth.api.impersonateUser({ body: { userId: String(id) }, headers, returnHeaders: true })
        for (const cookie of result.headers.getSetCookie()) responseHeaders.append('set-cookie', cookie)
        return { message: 'Impersonating', redirect: '/' }
      },
    },
  ],
})

// Admin log: read-only, filterable history of every admin write.
registerAdminModel(adminLogEntry, {
  slug: 'log-entries',
  icon: 'i-lucide-history',
  group: 'Administration',
  label: 'Log entry',
  labelPlural: 'Log entries',
  listDisplay: ['actionTime', 'userId', 'actionFlag', 'model', 'objectRepr'],
  searchFields: ['objectRepr', 'objectId', 'model'],
  ordering: ['-actionTime'],
  displayField: 'objectRepr',
  listFilter: ['actionFlag', 'model', 'userId', 'actionTime'],
  dateHierarchy: 'actionTime',
  permissions: { create: false, update: false, delete: false },
})

// Model change history (`defineModelMeta(table, { history })`): read-only, field by field.
registerAdminModel(knitHistory, {
  slug: 'history',
  icon: 'i-lucide-file-clock',
  group: 'Administration',
  label: 'History entry',
  labelPlural: 'History entries',
  listDisplay: ['time', 'userId', 'action', 'table', 'objectId'],
  searchFields: ['objectId', 'table', 'requestId'],
  ordering: ['-time'],
  displayField: 'objectId',
  listFilter: ['action', 'table', 'userId', 'time'],
  dateHierarchy: 'time',
  // One row per change of every tracked model: never counted, previous and next instead of pages.
  count: false,
  permissions: { create: false, update: false, delete: false },
})

// Groups. Permissions are assigned at /admin/auth/groups.
registerAdminModel(authGroup, {
  slug: 'groups',
  icon: 'i-lucide-users-round',
  group: 'Authentication',
  label: 'Group',
  listDisplay: ['name', 'createdAt'],
  searchFields: ['name'],
  ordering: ['name'],
  readonlyFields: ['createdAt', 'updatedAt'],
  help: { name: 'Assign this group\'s permissions and members at /admin/auth/groups.' },
})

// Organizations (NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED; the dashboard lists them only while it is on).
// Members and invitations are normally managed by the organization's owners at /accounts/organizations.
registerAdminModel(organization, {
  slug: 'organizations',
  icon: 'i-lucide-building-2',
  group: 'Authentication',
  label: 'Organization',
  listDisplay: ['name', 'slug', 'createdAt'],
  searchFields: ['name', 'slug'],
  ordering: ['name'],
  displayField: 'name',
  readonlyFields: ['id', 'createdAt'],
  prepopulatedFields: { slug: 'name' },
  dateHierarchy: 'createdAt',
  help: { metadata: 'JSON text, read by your own code.', slug: 'Unique short name: lowercase letters, digits and dashes.' },
  inlines: [
    tabularInline(member, { fkField: 'organizationId', fields: ['userId', 'role'], extra: 0 }),
  ],
})

// The sign-in library reads these rows as they are stored, so the admin keeps what it relies on:
// a member's role is one of its roles (compared as stored: `Owner` is not `owner`), and an
// organization keeps an owner. The rules are on the model, so they hold on the members' own form
// and on the inline of the organization's form alike.
defineModelMeta(member, { clean: cleanOrganizationMember })
// Connected once per process (this file is evaluated again on a dev reload).
const lastOwnerGuard = Symbol.for('knit.admin.lastOwnerGuard')
const guards = globalThis as { [lastOwnerGuard]?: () => void }
guards[lastOwnerGuard]?.()
guards[lastOwnerGuard] = signals.preDelete.connect(member, ({ instance, db }) => assertNotLastOwner(instance, db))

registerAdminModel(member, {
  slug: 'members',
  icon: 'i-lucide-contact',
  group: 'Authentication',
  label: 'Member',
  listDisplay: ['userId', 'organizationId', 'role', 'createdAt'],
  searchFields: ['role', 'userId', 'organizationId'],
  ordering: ['-createdAt'],
  readonlyFields: ['id', 'createdAt'],
  listFilter: ['role', 'organizationId'],
  choices: { role: ORGANIZATION_ROLES },
  help: { role: 'Owners may delete the organization; owners and admins manage its members and invitations. An organization always keeps one owner.' },
})

// An invitation says who was invited, where and as what: those are fixed once it is sent, and the
// only status set by hand is `canceled` (the invited user accepts or rejects, which creates the membership).
defineModelMeta(invitation, { clean: cleanOrganizationInvitation })

registerAdminModel(invitation, {
  slug: 'invitations',
  icon: 'i-lucide-mail-plus',
  group: 'Authentication',
  label: 'Invitation',
  listDisplay: ['email', 'organizationId', 'role', 'status', 'expiresAt', 'inviterId'],
  searchFields: ['email'],
  ordering: ['-createdAt'],
  displayField: 'email',
  readonlyFields: ['id', 'organizationId', 'email', 'role', 'createdAt'],
  listFilter: ['status', 'role', 'organizationId', 'expiresAt'],
  dateHierarchy: 'createdAt',
  choices: { status: ['pending', 'accepted', 'rejected', 'canceled'] },
  help: { status: 'Set it to `canceled` to withdraw the invitation; the invited user accepts or rejects it themselves.' },
  // Invitations are sent from the organization's page, which emails the link.
  permissions: { create: false },
})

// API tokens: who has which, and a way to revoke one. Never the token or its hash.
registerAdminModel(apiToken, {
  slug: 'api-tokens',
  icon: 'i-lucide-key-square',
  group: 'Authentication',
  label: 'API token',
  listDisplay: ['name', 'userId', 'start', 'expiresAt', 'lastUsedAt', 'revokedAt'],
  searchFields: ['name', 'start'],
  ordering: ['-createdAt'],
  displayField: 'name',
  listFilter: ['userId', 'revokedAt', 'expiresAt'],
  exclude: ['hash'],
  readonlyFields: ['id', 'userId', 'name', 'start', 'permissions', 'expiresAt', 'lastUsedAt', 'revokedAt', 'createdAt'],
  help: { permissions: 'The permissions the token is narrowed to. Empty: everything its user may do.' },
  permissions: { create: false },
  actions: [
    {
      name: 'revoke',
      label: 'Revoke selected',
      icon: 'i-lucide-ban',
      confirm: 'Revoke the selected tokens? Whatever uses them stops working.',
      async handler({ ids, db }) {
        let count = 0
        for (const id of ids) {
          if (await revokeApiToken(db as unknown as Parameters<typeof revokeApiToken>[0], String(id))) count++
        }
        return { message: `${count} token(s) revoked.`, params: { count } }
      },
    },
  ],
})

// Group and user permission pages (app/pages/admin/auth/**), linked under Authentication.
registerAdminPage({ path: 'auth', label: 'Permissions', icon: 'i-lucide-key-round', group: 'Authentication', permission: 'auth.view_group' })

// Task queue monitor: inspect, retry or clean up jobs.
registerAdminModel(knitTask, {
  slug: 'tasks',
  icon: 'i-lucide-list-checks',
  group: 'Administration',
  label: 'Task',
  listDisplay: ['name', 'status', 'attempts', 'runAt', 'finishedAt', 'error'],
  searchFields: ['name', 'id', 'error'],
  ordering: ['-createdAt'],
  displayField: 'name',
  listFilter: ['status', 'name', 'runAt'],
  dateHierarchy: 'createdAt',
  readonlyFields: ['id', 'name', 'status', 'attempts', 'result', 'error', 'startedAt', 'finishedAt', 'lockedBy', 'lockedUntil', 'traceContext', 'createdAt', 'updatedAt'],
  help: { payload: 'JSON passed to the task. Editable while the task is pending.' },
  permissions: { create: false },
  actions: [
    {
      name: 'retry',
      label: 'Retry selected',
      icon: 'i-lucide-rotate-ccw',
      confirm: 'Queue the selected tasks to run again now?',
      async handler({ ids, db }) {
        const rows = await db
          .update(knitTask)
          .set({ status: 'pending', attempts: 0, error: null, lockedBy: null, runAt: new Date() })
          .where(inArray(knitTask.id, ids.map(String)))
          .returning({ id: knitTask.id })
        return { message: `${rows.length} task(s) queued to run again.`, params: { count: rows.length } }
      },
    },
  ],
})
