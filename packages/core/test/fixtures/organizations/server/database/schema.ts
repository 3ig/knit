/**
 * `orgfix_project`: rows that belong to an organization. The policy scopes every read to the
 * active organization, puts new rows in it, and lets only its owners and admins delete them.
 * The table itself comes from the test's extra migration (see test/e2e/organizations.test.ts).
 */
import { integer, pgTable, serial, text, timestamp, varchar } from 'drizzle-orm/pg-core'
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

/**
 * `orgfix_board`: a model without a policy that links to projects (which have one) through
 * `orgfix_board_project`: a board can hold projects of organizations its editor can't see.
 */
export const board = pgTable('orgfix_board', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 120 }).notNull(),
})

export const boardProject = pgTable('orgfix_board_project', {
  id: serial('id').primaryKey(),
  boardId: integer('board_id').notNull().references(() => board.id, { onDelete: 'cascade' }),
  projectId: integer('project_id').notNull().references(() => project.id, { onDelete: 'cascade' }),
})

/** The SQL statements of the boards' tables, for the test's extra migration. */
export const BOARD_TABLES_SQL = [
  `CREATE TABLE "orgfix_board" (
  "id" serial PRIMARY KEY NOT NULL,
  "name" varchar(120) NOT NULL
);`,
  `CREATE TABLE "orgfix_board_project" (
  "id" serial PRIMARY KEY NOT NULL,
  "board_id" integer NOT NULL REFERENCES "orgfix_board"("id") ON DELETE cascade,
  "project_id" integer NOT NULL REFERENCES "orgfix_project"("id") ON DELETE cascade
);`,
]
