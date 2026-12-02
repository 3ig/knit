---
name: knit-add-model
description: Add or change a model (Drizzle table) in a Knit app, end to end - schema, relations, migration, admin registration and verification. Use when asked to add a table, field or model, or to change one, in a Knit project.
---

# Add or change a Knit model

1. **Look first.** Call the `knit` MCP tool `knit_describe` with `section: "models"` (or run `pnpm -s manage describe --json`). Note the app's label and the existing tables, and that relations are named for `with:`.
2. **Pick the app.**
   - The layer is `layers/<app>/`.
   - No suitable app yet: run `pnpm manage startapp <name>` (it writes a starter model with admin, API, page, seed and test to copy from); a running `pnpm dev` restarts itself and picks it up.
   - The table name must be `<label>_<model>`, the label being `knit.app` in the layer's `nuxt.config.ts` or the layer name in snake_case.
3. **Edit `layers/<app>/server/database/schema.ts`.**
   - Use explicit snake_case column names, e.g. `createdAt: timestamp('created_at', …)`.
   - Give the table exactly one single-column primary key.
   - Point foreign keys at imported tables (`user` from `@knit-framework/core/schema`).
   - Add `relations()` for anything you'll query with `with:`.
   - Model behavior goes at the bottom of the file: `defineModelMeta(table, { ordering, validators, clean })` and signal receivers. These must use the `db` they are given.
4. **Preview, then write the migration.**
   - Preview the SQL with `pnpm manage makemigrations --dry-run` (or the MCP tool `knit_pending_migration_sql`).
   - Then run `pnpm manage makemigrations --name <slug>`.
   - If it says drizzle-kit must ask about a rename, split the change: add the new column, migrate, then drop the old one.
5. **Apply it** with `pnpm manage migrate`. This works while `pnpm dev` runs, and `pnpm dev` also applies migrations when it starts.
6. **Admin:** register the table in `layers/<app>/admin.ts` with `registerAdminModel(table, { listDisplay, searchFields, listFilter, ordering, readonlyFields })`, using field *keys* (camelCase JS names). A running `pnpm dev` picks up a new or changed `admin.ts` without a restart.
   - Need more than options? A count or other derived value in the list is a computed column (`listDisplay: ['title', { name: 'comments', value: (row, { objects }) => objects(comment).count({ postId: row.id }) }]`); a special input is a custom widget (`widgets: { color: { component: 'ColorPicker' } }`); extra content on the change form is a panel (`panels: [{ component: 'PostComments' }]`). Components go in `layers/<app>/app/admin/<Name>.vue` and are named without the `Admin` prefix. Dashboard cards and custom admin pages: `registerDashboardCard`, `registerAdminPage`. See "Extending the admin" in `docs/admin.md`.
7. **Verify.**
   - `pnpm -s manage check --json` (MCP: `knit_check`) has no errors. It catches unknown admin fields, missing prefixes and clashes.
   - `pnpm typecheck` and `pnpm lint` pass.
   - Add a test: `pnpm manage generate test <app> <name> --table <export>`, then `pnpm manage test --unit`.
   - Then open `/admin` and create a record, including one that fails validation.
8. **Writes in code** go through `useModel(table)`, not raw `useDB().insert`, so validators and signals run.

Guides: `knit_docs` topics `models`, `admin`, `cli` (or `docs/models.md`, `docs/admin.md`).
