---
name: knit-add-permission
description: Add a custom permission to a Knit app, enforce it on the server and grant it to a group or user - customPermissions, requirePermission, resource rules, row-level policies (incl. organization-scoped rows), seeds and a denied-request test. Use when asked to restrict who can do something, add a role-like capability ("only editors can publish"), limit users to their own rows ("editors change only their own posts") or their organization's rows ("each team sees only its projects"), or grant permissions in a Knit project.
---

# Add a permission and grant it

1. **Look first.**
   - `knit_describe` with `section: "models"` lists each model's permissions (`<label>.view_<model>`, `add_`, `change_`, `delete_`).
   - `knit_describe` with `section: "resources"` shows which rule guards each API action.
   - The four model permissions may already be enough: use them before inventing a new one.
2. **Declare a custom permission** in `layers/<app>/admin.ts`: `registerAdminModel(table, { customPermissions: ['publish_post'] })`. Its full name is `<label>.publish_post`, the label being the app label (`knit.app` in the layer's `nuxt.config.ts`).
3. **Enforce it on the server.** The UI check `useAuth().can(perm)` only hides buttons.
   - Server route: `await requirePermission(event, 'blog.publish_post')` in a route under `layers/<app>/server/api/` (auto-imported there).
   - Resource: put the name in the action's rule, e.g. `permissions: { update: 'blog.publish_post' }` or `[isOwner('authorId'), 'blog.change_post']` (any rule allows).
   - Only some rows ("their own posts", "their team's tickets"): a row-level policy on the model, in `layers/<app>/server/database/schema.ts` (`pnpm manage generate policy <app> <model>` writes a starting one): `defineModelMeta(table, { policy: { assignOwner: 'authorId', change: [isRowOwner('authorId'), 'blog.change_any_post'] } })`. The admin, resources and broadcasts all apply it; your own server code applies it with `useModel(table).as(await requestActor(event))`. Use `scope` only for rows a user must not see at all (it hides them from visitors too). Guide: `knit_docs { "topic": "permissions" }`.
   - Rows that belong to an organization ("each customer sees only their company's projects"): turn on organizations (`NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED=true`), give the model an `organizationId` column referencing `organization.id` from `@knit-framework/core/schema`, and run `pnpm manage generate policy <app> <model> --organization`: `scope: inActiveOrganization('organizationId')`, `assignOrganization: 'organizationId'`, and `hasOrganizationRole('owner', 'admin')` for what only the organization's admins may do. `ctx.organization` (`{ id, role }` or `null`) is in every rule. In tests, `createTestClient().switchOrganization(id)`. Guide: `knit_docs { "topic": "organizations" }`.
4. **Create the permission rows.** The server creates them when it starts. A running `pnpm dev` reloads on the `admin.ts` change; restart it if the permission is still unknown. Granting before that fails with `KNIT_E1903` (`knit_docs { "topic": "errors/KNIT_E1903" }`).
5. **Grant it.**
   - By hand: `/admin/auth/groups/:id` (a matrix per group) or `/admin/auth/users/:id`.
   - In code (a seed or command): `permissionIds(db, [...])`, then `setGroupPermissions` and `addUserToGroup` from `@knit-framework/core/permissions`. The full seed is in the auth guide, "Grant a permission in code". Run it with `pnpm manage seed` (stop `pnpm dev` first on PGlite).
6. **Verify.**
   - `pnpm -s manage check --json` (MCP: `knit_check`) has no errors; `pnpm typecheck` passes.
   - `knit_resource` shows the new rule on the resource's endpoints.
   - An e2e test with one allowed request and one denied: 403 for a signed-in user without the permission, 401 when signed out. Follow the `knit-write-e2e-test` skill.
   - Sign in as a user in the group and as one outside it, and try the action.

Guides: `knit_docs { "topic": "auth" }` (or `docs/auth.md`), section "Groups & permissions"; `knit_docs { "topic": "permissions" }` for row-level rules.
