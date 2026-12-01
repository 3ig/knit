# KNIT_E1208: drizzle-kit needs to ask about a rename

drizzle-kit can't tell whether you renamed a table or column, and there is no terminal to ask you.

## What you see

```text
drizzle-kit has to ask whether a table or column was renamed, and there is no interactive terminal. Run `pnpm manage makemigrations` in a terminal and answer the prompt, or split the change: add the new column/table, run makemigrations, then remove the old one and run it again.
```

## Why

When a schema change removes a column and adds another in the same table (or removes one table and adds another), drizzle-kit can't know whether you renamed it, which keeps the data, or dropped one and created another. It asks interactively. In CI, in an agent's shell or anywhere stdin isn't a terminal, it can't ask, so Knit stops with this message instead of drizzle-kit's stack trace.

`makemigrations --check` treats this as "the schema has changes" and doesn't fail with this error.

## How to fix it

- **Run it in a terminal** and answer the prompt (choose the rename to keep the data):

```bash
pnpm manage makemigrations --name rename_title
```

- **No terminal available** (an agent, CI): split the change into steps that need no question.
  1. Add the new column next to the old one and generate a migration:

     ```bash
     pnpm manage makemigrations --name add_headline
     ```

  2. Copy the data if you need it (an empty migration for custom SQL: `pnpm manage makemigrations --empty`).
  3. Remove the old column and generate again:

     ```bash
     pnpm manage makemigrations --name drop_title
     ```

Splitting drops the old column, so copy the data in step 2 if you need it.

## See also

- [`manage` CLI: Migrations](../cli.md#migrations)
- [Troubleshooting](../troubleshooting.md)
- [All error codes](index.md)
