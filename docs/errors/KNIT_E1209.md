# KNIT_E1209: The auth tables don't exist yet

A command that works with users ran against a database that has no user tables yet.

## What you see

From `pnpm manage createsuperuser` or `pnpm manage changepassword`:

```text
The auth tables do not exist yet. Run `pnpm manage makemigrations && pnpm manage migrate`.
```

## Why

Users, sessions, accounts and permissions live in tables that `@knit-framework/core` defines, created by your project's migrations like any other table. Before it writes a user, the command checks that these tables exist. They don't when the database is new and no migration has been applied, when no migration has been generated yet, or when the command runs against a different database than you expect (for example `DATABASE_URL` is set in one shell and not in another).

## How to fix it

Generate the migrations if the project has none, then apply them:

```bash
pnpm manage makemigrations
pnpm manage migrate
```

Then run the command again:

```bash
pnpm manage createsuperuser
```

If migrations exist and `pnpm manage showmigrations` shows them applied, the command is probably using another database. Check `DATABASE_URL` and `NUXT_KNIT_DATA_DIR` in `apps/web/.env` and in your shell.

You can also create the first admin in the browser: start `pnpm dev` (it applies pending migrations) and open `/admin`.

## See also

- [Users, staff and superusers](../auth.md#users-staff-and-superusers)
- [`manage` CLI: Data and users](../cli.md#data-and-users)
- [All error codes](index.md)
