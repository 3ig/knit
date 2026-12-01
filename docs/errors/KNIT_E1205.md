# KNIT_E1205: The migration is already applied

`pnpm manage removemigration` won't delete a migration that the database has already run.

## What you see

```text
0004_add_products is already applied to this database. Knit migrations only go forward: change the schema and run `pnpm manage makemigrations` to undo it with a new migration (or, for a throwaway dev database, delete apps/web/.data and use --force).
```

## Why

Before deleting the newest migration, `removemigration` asks the database (or the running `pnpm dev`) which migrations are applied. If the newest one is, deleting its file would leave the database with tables and columns that no migration describes: the next `makemigrations` would generate them again, and applying that would fail. Knit migrations only go forward, so the way back from an applied migration is another migration.

## How to fix it

- **The usual fix:** edit the schema to undo the change, then create a new migration and apply it:

```bash
pnpm manage makemigrations --name undo_add_products
pnpm manage migrate
```

- **A local PGlite database you don't need:** delete it and remove the migration without the check. The next `pnpm dev` or `pnpm manage migrate` starts from an empty database:

```bash
rm -rf apps/web/.data
pnpm manage removemigration --force
```

- **Applied somewhere else but not here** (another machine, staging): `--force` skips the check, but only do that if no shared database has run it. Removing a migration that production has applied breaks the next deploy.

## See also

- [`manage` CLI: Migrations](../cli.md#migrations)
- [All error codes](index.md)
