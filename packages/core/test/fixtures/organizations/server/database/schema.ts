/**
 * `orgfix_project`: rows that belong to an organization. The policy scopes every read to the
 * active organization, puts new rows in it, and lets only its owners and admins delete them.
 * The table itself comes from the test's extra migration (see test/e2e/organizations.test.ts).
 */
import { pgTable, serial, text, timestamp, varchar } from 'drizzle-orm/pg-core'
import { organization, user } from '../../../../../server/database/schema'
import { defineModelMeta, hasOrganizationRole, inActiveOrganization } from '../../../../../server/lib/models'

export const project = pgTable('orgfix_project', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 120 }).notNull(),
  organizationId: text('organization_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  ownerId: text('owner_id').references(() => user.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

defineModelMeta(project, {
  policy: {
    scope: inActiveOrganization('organizationId'),
    assignOrganization: 'organizationId',
    assignOwner: 'ownerId',
    delete: hasOrganizationRole('owner', 'admin'),
  },
})

/** The SQL the test's extra migration runs. */
export const PROJECT_TABLE_SQL = `CREATE TABLE "orgfix_project" (
  "id" serial PRIMARY KEY NOT NULL,
  "name" varchar(120) NOT NULL,
  "organization_id" text NOT NULL REFERENCES "auth_organization"("id") ON DELETE cascade,
  "owner_id" text REFERENCES "auth_user"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);`
