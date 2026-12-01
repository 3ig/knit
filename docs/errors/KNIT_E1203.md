# KNIT_E1203: Unknown migration

You asked for a migration by name or number, and no migration in the journal matches it.

## What you see

```text
Unknown migration "0009". Known migrations: 0000_initial, 0001_add_products, 0002_blog_comments.
```

## Why

`pnpm manage sqlmigrate <name>` looks the migration up in `meta/_journal.json` of the app's migrations folder. A name matches when it is the full tag (`0001_add_products`), its number (`0001`), or the start of the tag followed by `_`. Anything else, such as a number that doesn't exist yet, a typo, or the part after the number on its own (`add_products`), is unknown.

The list in the message is every migration Knit found. If it says `none`, the folder has no journal: no migrations were made yet, or the command is looking in a different folder than you expect (`"knit".migrationsDir` in the root `package.json`).

## How to fix it

Use a tag or number from the list:

```bash
pnpm manage sqlmigrate 0001
pnpm manage sqlmigrate 0001_add_products
```

See every migration and whether it is applied:

```bash
pnpm manage showmigrations
```

If the migration you want isn't listed, it was never generated (run `pnpm manage makemigrations`), or it exists on another branch and you need to merge or pull it.

## See also

- [`manage` CLI: Migrations](../cli.md#migrations)
- [All error codes](index.md)
