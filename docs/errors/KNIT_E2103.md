# KNIT_E2103: The new project could not be set up

`pnpm create knit` wrote the project and installed it, but creating the initial migration failed.

## What you see

```text
$ pnpm manage makemigrations --name initial
…
Error: Creating the initial migration failed (see above).
```

The output of `makemigrations` above the message says what went wrong.

## Why

After `pnpm install`, `pnpm create knit` runs `pnpm manage makemigrations --name initial`, so the first commit includes the migration for Knit's own tables and the example apps. This step loads the project the same way `pnpm dev` does, so it fails on any problem that would stop the project from loading: Node older than 22, an install that completed without a needed package, or an environment variable from your shell (such as `DATABASE_URL` or `NUXT_KNIT_*`) with a value Knit can't use. The project files and `node_modules` are already in place.

## How to fix it

Read the error above the message. Fix it, then run the step yourself in the new folder:

```bash
cd my-knit-app
pnpm manage makemigrations --name initial
```

A health check points out most setup problems:

```bash
pnpm manage check
```

When the migration exists, start the server. It applies the migration and prints the admin URL:

```bash
pnpm dev
```

`pnpm create knit` skips git setup when this step fails, so run `git init` yourself if you want a repository.

## See also

- [Getting started](../getting-started.md)
- [Troubleshooting](../troubleshooting.md)
- [All error codes](index.md)
