/**
 * @knit-framework/core schema — BetterAuth tables (incl. the `admin()` plugin fields) and the
 * groups & permissions tables.
 * Discovered automatically like any other layer's `server/database/schema.ts`.
 */
import { boolean, index, integer, jsonb, pgTable, serial, text, timestamp, unique, varchar } from 'drizzle-orm/pg-core'

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
}

/**
 * `auth_user`: Better Auth users, with the admin plugin's `role` and ban fields and the two-factor plugin's flag.
 * @signature const user: PgTable // auth_user: id, name, email, emailVerified, image, role, banned, banReason, banExpires, twoFactorEnabled, createdAt, updatedAt
 */
export const user = pgTable('auth_user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  // admin() plugin
  role: text('role'),
  banned: boolean('banned').default(false),
  banReason: text('ban_reason'),
  banExpires: timestamp('ban_expires', { withTimezone: true }),
  // twoFactor() plugin
  twoFactorEnabled: boolean('two_factor_enabled').default(false),
  ...timestamps,
})

/**
 * `auth_session`: Better Auth sign-in sessions, one row per signed-in browser or device.
 * @signature const session: PgTable // auth_session: id, expiresAt, token, ipAddress, userAgent, userId, impersonatedBy, activeOrganizationId, createdAt, updatedAt
 */
export const session = pgTable(
  'auth_session',
  {
    id: text('id').primaryKey(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    token: text('token').notNull().unique(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    // admin() plugin
    impersonatedBy: text('impersonated_by'),
    // organization() plugin: the organization the session acts in (`ctx.organization` in policies).
    activeOrganizationId: text('active_organization_id'),
    ...timestamps,
  },
  t => [index('auth_session_user_id_idx').on(t.userId)],
)

/**
 * `auth_account`: a user's sign-in methods (the email/password hash, or a social provider's tokens).
 * @signature const account: PgTable // auth_account: id, accountId, providerId, userId, accessToken, refreshToken, idToken, accessTokenExpiresAt, refreshTokenExpiresAt, scope, password, createdAt, updatedAt
 */
export const account = pgTable(
  'auth_account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
    scope: text('scope'),
    password: text('password'),
    ...timestamps,
  },
  t => [index('auth_account_user_id_idx').on(t.userId)],
)

/**
 * `auth_verification`: short-lived Better Auth tokens (email verification, password reset).
 * @signature const verification: PgTable // auth_verification: id, identifier, value, expiresAt, createdAt, updatedAt
 */
export const verification = pgTable(
  'auth_verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ...timestamps,
  },
  t => [index('auth_verification_identifier_idx').on(t.identifier)],
)

/**
 * `auth_two_factor`: a user's authenticator-app secret and backup codes (both encrypted), once two-factor authentication is set up.
 * @signature const twoFactor: PgTable // auth_two_factor: id, secret, backupCodes, userId, verified, failedVerificationCount, lockedUntil
 */
export const twoFactor = pgTable(
  'auth_two_factor',
  {
    id: text('id').primaryKey(),
    secret: text('secret').notNull(),
    backupCodes: text('backup_codes').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    verified: boolean('verified').default(true),
    failedVerificationCount: integer('failed_verification_count').default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
  },
  t => [index('auth_two_factor_secret_idx').on(t.secret), index('auth_two_factor_user_id_idx').on(t.userId)],
)

/**
 * `auth_passkey`: a user's registered passkeys (WebAuthn credentials).
 * @signature const passkey: PgTable // auth_passkey: id, name, publicKey, userId, credentialID, counter, deviceType, backedUp, transports, aaguid, createdAt
 */
export const passkey = pgTable(
  'auth_passkey',
  {
    id: text('id').primaryKey(),
    name: text('name'),
    publicKey: text('public_key').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    credentialID: text('credential_id').notNull(),
    counter: integer('counter').notNull(),
    deviceType: text('device_type').notNull(),
    backedUp: boolean('backed_up').notNull(),
    transports: text('transports'),
    aaguid: text('aaguid'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  t => [index('auth_passkey_user_id_idx').on(t.userId), index('auth_passkey_credential_id_idx').on(t.credentialID)],
)

// ---------------------------------------------------------------------------
// Organizations (BetterAuth organization() plugin; on with NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED)
// ---------------------------------------------------------------------------

/**
 * `auth_organization`: an organization (a team, a company, a customer account) users belong to.
 * @signature const organization: PgTable // auth_organization: id, name, slug, logo, metadata, createdAt
 */
export const organization = pgTable('auth_organization', {
  // BetterAuth sets the id; rows added from the admin get a random one.
  id: text('id').primaryKey().$defaultFn(() => globalThis.crypto.randomUUID()),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  logo: text('logo'),
  /** JSON text BetterAuth reads and writes as an object. */
  metadata: text('metadata'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * `auth_member`: a user's membership in an organization, with their role there (`owner`, `admin` or `member`; comma-separated for several).
 * @signature const member: PgTable // auth_member: id, organizationId, userId, role, createdAt
 */
export const member = pgTable(
  'auth_member',
  {
    id: text('id').primaryKey().$defaultFn(() => globalThis.crypto.randomUUID()),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('member'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    unique('auth_member_organization_user_unique').on(t.organizationId, t.userId),
    index('auth_member_user_id_idx').on(t.userId),
  ],
)

/**
 * `auth_invitation`: an emailed invitation to join an organization (`pending`, `accepted`, `rejected` or `canceled`).
 * @signature const invitation: PgTable // auth_invitation: id, organizationId, email, role, status, expiresAt, inviterId, createdAt
 */
export const invitation = pgTable(
  'auth_invitation',
  {
    id: text('id').primaryKey().$defaultFn(() => globalThis.crypto.randomUUID()),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    role: text('role'),
    status: text('status').notNull().default('pending'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    inviterId: text('inviter_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [index('auth_invitation_organization_id_idx').on(t.organizationId), index('auth_invitation_email_idx').on(t.email)],
)

// ---------------------------------------------------------------------------
// Groups & permissions
// ---------------------------------------------------------------------------

/**
 * A named set of permissions that users can belong to.
 * @signature const authGroup: PgTable // auth_group: id, name, createdAt, updatedAt
 */
export const authGroup = pgTable('auth_group', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 150 }).notNull().unique(),
  ...timestamps,
})

/**
 * One permission, addressed as `<app>.<codename>`, e.g. `blog.change_post`.
 * Rows for registered admin models are created automatically at startup.
 * @signature const authPermission: PgTable // auth_permission: id, app, model, codename, name, createdAt
 */
export const authPermission = pgTable(
  'auth_permission',
  {
    id: serial('id').primaryKey(),
    /** App label, e.g. `blog` (the table-name prefix). */
    app: varchar('app', { length: 100 }).notNull(),
    /** Model name within the app, e.g. `post`; null for app-wide permissions. */
    model: varchar('model', { length: 100 }),
    /** e.g. `view_post`, `publish_post`. */
    codename: varchar('codename', { length: 100 }).notNull(),
    /** Human description, e.g. "Can view post". */
    name: varchar('name', { length: 255 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [unique('auth_permission_app_codename_unique').on(t.app, t.codename)],
)

/**
 * `auth_user_groups`: which groups each user belongs to.
 * @signature const authUserGroups: PgTable // auth_user_groups: id, userId, groupId
 */
export const authUserGroups = pgTable(
  'auth_user_groups',
  {
    id: serial('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    groupId: integer('group_id')
      .notNull()
      .references(() => authGroup.id, { onDelete: 'cascade' }),
  },
  t => [
    unique('auth_user_groups_user_group_unique').on(t.userId, t.groupId),
    index('auth_user_groups_group_id_idx').on(t.groupId),
  ],
)

/**
 * `auth_group_permissions`: the permissions each group grants.
 * @signature const authGroupPermissions: PgTable // auth_group_permissions: id, groupId, permissionId
 */
export const authGroupPermissions = pgTable(
  'auth_group_permissions',
  {
    id: serial('id').primaryKey(),
    groupId: integer('group_id')
      .notNull()
      .references(() => authGroup.id, { onDelete: 'cascade' }),
    permissionId: integer('permission_id')
      .notNull()
      .references(() => authPermission.id, { onDelete: 'cascade' }),
  },
  t => [
    unique('auth_group_permissions_group_permission_unique').on(t.groupId, t.permissionId),
    index('auth_group_permissions_permission_id_idx').on(t.permissionId),
  ],
)

/**
 * `auth_user_permissions`: permissions granted to a user directly, besides those of their groups.
 * @signature const authUserPermissions: PgTable // auth_user_permissions: id, userId, permissionId
 */
export const authUserPermissions = pgTable(
  'auth_user_permissions',
  {
    id: serial('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    permissionId: integer('permission_id')
      .notNull()
      .references(() => authPermission.id, { onDelete: 'cascade' }),
  },
  t => [
    unique('auth_user_permissions_user_permission_unique').on(t.userId, t.permissionId),
    index('auth_user_permissions_permission_id_idx').on(t.permissionId),
  ],
)

/**
 * Admin history. Written by the admin's write
 * endpoints and actions; read by the dashboard's "Recent actions" and each object's History page.
 * @signature const adminLogEntry: PgTable // admin_log_entry: id, actionTime, userId, model, objectId, objectRepr, actionFlag, changeMessage
 */
export const adminLogEntry = pgTable(
  'admin_log_entry',
  {
    id: serial('id').primaryKey(),
    actionTime: timestamp('action_time', { withTimezone: true }).notNull().defaultNow(),
    userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
    /** Admin slug of the model. */
    model: varchar('model', { length: 100 }).notNull(),
    objectId: text('object_id').notNull(),
    objectRepr: varchar('object_repr', { length: 200 }).notNull(),
    actionFlag: text('action_flag', { enum: ['add', 'change', 'delete', 'action'] }).notNull(),
    /** JSON `AdminChangeMessage`: changed fields, action name, inline counts… */
    changeMessage: jsonb('change_message'),
  },
  t => [
    index('admin_log_entry_object_idx').on(t.model, t.objectId),
    index('admin_log_entry_action_time_idx').on(t.actionTime),
  ],
)
/**
 * `knit_history`: field-level change history of the models with `defineModelMeta(table, { history })`,
 * written by `useModel` inside each write's transaction. `changes` is `{ field: [before, after] }`.
 * @signature const knitHistory: PgTable // knit_history: id, time, table, objectId, action, userId, changes, requestId
 */
export const knitHistory = pgTable(
  'knit_history',
  {
    id: serial('id').primaryKey(),
    time: timestamp('time', { withTimezone: true }).notNull().defaultNow(),
    /** SQL table name of the model. */
    table: varchar('table', { length: 100 }).notNull(),
    objectId: text('object_id').notNull(),
    action: text('action', { enum: ['create', 'update', 'delete', 'soft_delete', 'restore'] }).notNull(),
    userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
    /** `{ field: [before, after] }`, JSON values; redacted values are `'[redacted]'`. */
    changes: jsonb('changes').$type<Record<string, [unknown, unknown]>>().notNull(),
    requestId: varchar('request_id', { length: 100 }),
  },
  t => [
    index('knit_history_object_idx').on(t.table, t.objectId),
    index('knit_history_time_idx').on(t.time),
  ],
)

/**
 * Rate limit counts for the `database` store: one row per caller and window.
 * @signature const knitRateLimit: PgTable // knit_rate_limit: key, count, expiresAt
 */
export const knitRateLimit = pgTable(
  'knit_rate_limit',
  {
    /** What is limited, who is calling and the window length. */
    key: text('key').primaryKey(),
    count: integer('count').notNull().default(0),
    /** When this window ends and the count starts over. */
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  t => [index('knit_rate_limit_expires_at_idx').on(t.expiresAt)],
)

/**
 * API tokens: keys a script, a mobile app or another server sends as `Authorization: Bearer …`
 * to act as a user. Only a hash of the token is stored.
 * @signature const apiToken: PgTable // knit_api_token: id, userId, name, start, hash, permissions, expiresAt, lastUsedAt, revokedAt, createdAt
 */
export const apiToken = pgTable(
  'knit_api_token',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    /** The first characters of the token, to tell tokens apart. */
    start: varchar('start', { length: 16 }).notNull(),
    /** SHA-256 of the token, hex. */
    hash: varchar('hash', { length: 64 }).notNull().unique('knit_api_token_hash_unique'),
    /** Permission codenames the token is narrowed to; `null` is everything its user may do. */
    permissions: jsonb('permissions').$type<string[] | null>(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [index('knit_api_token_user_id_idx').on(t.userId)],
)

// Column helpers for model options (soft delete, full-text search).
export { searchIndex, searchVector, softDeleteColumn, type SearchVectorOptions, type SearchWeight } from '../lib/models/columns'

// Platform tables (the task queue): defined next to their framework code, merged into the schema here.
export {
  /**
   * `knit_task`: the database task queue (one row per enqueued task run).
   * @signature const knitTask: PgTable // knit_task: id, name, payload, status, attempts, maxAttempts, result, error, runAt, startedAt, finishedAt, lockedBy, lockedUntil, traceContext, createdAt, updatedAt
   */
  knitTask,
  /**
   * `knit_task_schedule`: one row per scheduled run (task name and the cron time it was due); inserting
   * the row is how exactly one process claims each run.
   * @signature const knitTaskSchedule: PgTable // knit_task_schedule: name, runAt, claimedBy, createdAt
   */
  knitTaskSchedule,
} from '../lib/tasks/schema'

/** A row of `auth_user`. */
export type User = typeof user.$inferSelect
/** A row of `auth_session`. */
export type Session = typeof session.$inferSelect
/** A row of `auth_group`. */
export type AuthGroup = typeof authGroup.$inferSelect
/** A row of `auth_permission`. */
export type AuthPermission = typeof authPermission.$inferSelect
/** A row of `admin_log_entry` (the admin history). */
export type AdminLogEntryRow = typeof adminLogEntry.$inferSelect
/** A row of `knit_api_token`. */
export type ApiTokenRow = typeof apiToken.$inferSelect
/** A row of `knit_history` (the model change history). */
export type KnitHistoryRow = typeof knitHistory.$inferSelect
