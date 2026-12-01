# KNIT_E1204: Only the newest migration can be removed

`pnpm manage removemigration` was given the name of a migration that isn't the newest one.

## What you see

```text
Only the newest migration can be removed; that is 0004_add_products, not "0002".
```

## Why

`removemigration` is the undo for a `makemigrations` you didn't mean to run. Each migration has a snapshot of the whole schema that the next one is generated from, so removing one from the middle would break the chain: the next `makemigrations` would compare against the wrong snapshot. Knit therefore only removes the newest migration.

The name argument is optional. It's a safety check that you are removing the migration you think you are. It matches the full tag (`0004_add_products`), the number (`0004`) or the part after it (`add_products`). This error means it named a different one.

## How to fix it

- To remove the newest migration, name it, or leave the name out:

```bash
pnpm manage removemigration 0004
pnpm manage removemigration
```

- To undo an older migration, remove the newer ones first, one at a time, newest first. Each must not be applied yet ([KNIT_E1205](KNIT_E1205.md)).
- If the older migration is already applied, don't remove it: change the schema back and create a new migration:

```bash
pnpm manage makemigrations --name revert_featured_flag
```

## See also

- [`manage` CLI: Migrations](../cli.md#migrations)
- [All error codes](index.md)
