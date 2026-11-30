/**
 * @framework/core schema — BetterAuth tables (incl. the `admin()` plugin fields).
 * Discovered automatically like any other layer's `server/database/schema.ts`.
 */
import { boolean, index, jsonb, pgTable, serial, text, timestamp, varchar } from 'drizzle-orm/pg-core'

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

export type User = typeof user.$inferSelect
export type Session = typeof session.$inferSelect
export type AdminLogEntryRow = typeof adminLogEntry.$inferSelect
