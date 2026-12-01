# KNIT_E1212: inspectdb would overwrite the schema

`pnpm manage inspectdb` was told to write into a layer's `server/database` folder, where it would replace `schema.ts`.

## What you see

```text
Refusing to write into server/database (it would overwrite schema.ts). Pick a sub-folder.
```

## Why

`inspectdb` reads the tables of the current database and writes Drizzle code for them with `drizzle-kit pull`. drizzle-kit writes a file called `schema.ts` (and `relations.ts`) into the output folder. If that folder were `server/database`, it would overwrite the layer's real schema, the file Knit merges, migrates and queries, with generated code that has no app prefix checks, meta, or signals.

By default `inspectdb` writes to `<layer>/.inspectdb/`. A dot-folder keeps the generated code out of `pnpm typecheck` and the build until you've reviewed it. You see this error only when `--out` points at `server/database`.

## How to fix it

Use the default folder, or any other folder:

```bash
pnpm manage inspectdb shop
pnpm manage inspectdb shop --out .inspectdb/legacy
```

Then review the generated `schema.ts`, move the tables you want into `layers/shop/server/database/schema.ts` (renamed to `shop_<model>` if needed) and delete the output folder.

## See also

- [`manage` CLI: Migrations](../cli.md#migrations)
- [All error codes](index.md)
