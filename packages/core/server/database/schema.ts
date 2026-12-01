/**
 * @knit-framework/core schema — BetterAuth tables (incl. the `admin()` plugin fields) and the
 * Django-style groups & permissions tables (`django.contrib.auth`).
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
  ...timestamps,
})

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
    ...timestamps,
  },
  t => [index('auth_session_user_id_idx').on(t.userId)],
)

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

// ---------------------------------------------------------------------------
// Groups & permissions (Django: django.contrib.auth Group / Permission)
// ---------------------------------------------------------------------------

/** A named set of permissions that users can belong to (Django: `Group`). */
export const authGroup = pgTable('auth_group', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 150 }).notNull().unique(),
  ...timestamps,
})

/**
 * One permission, addressed as `<app>.<codename>`, e.g. `blog.change_post` (Django: `Permission`).
 * Rows for registered admin models are created automatically at startup.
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
 * Admin history (Django: `django.contrib.admin.models.LogEntry`). Written by the admin's write
 * endpoints and actions; read by the dashboard's "Recent actions" and each object's History page.
 */
export const adminLogEntry = pgTable(
  'admin_log_entry',
  {
    id: serial('id').primaryKey(),
    actionTime: timestamp('action_time', { withTimezone: true }).notNull().defaultNow(),
    userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
    /** Admin slug of the model (Django: `content_type`). */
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
// Platform tables (the task queue): defined next to their framework code, merged into the schema here.
export { knitTask, knitTaskSchedule } from '../lib/tasks/schema'

export type User = typeof user.$inferSelect
export type Session = typeof session.$inferSelect
export type AuthGroup = typeof authGroup.$inferSelect
export type AuthPermission = typeof authPermission.$inferSelect
export type AdminLogEntryRow = typeof adminLogEntry.$inferSelect
