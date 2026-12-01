# KNIT_E2010: pnpm install failed

`pnpm manage startapp` or `pnpm create knit` ran `pnpm install`, and it exited with an error.

## What you see

```text
pnpm install failed.
```

From `pnpm create knit`:

```text
Error: pnpm install failed (see above).
```

pnpm's own error is printed just above this line.

## Why

A new app is a new workspace package, and a new project needs its dependencies, so both commands run `pnpm install` for you. The files are already written when it fails. The cause is in pnpm's output: no network or a registry that can't be reached, a Node version older than the project needs (Node 22 or later), a lockfile problem, or a package that failed to build. For `startapp`, the app was also already added to `extends` in the app's `nuxt.config.ts`.

## How to fix it

Read pnpm's error above the message and fix that. Then run the install yourself from the project root:

```bash
pnpm install
```

After `startapp`, continue with the next steps it would have printed:

```bash
pnpm manage makemigrations --name shop_initial
pnpm manage migrate
```

After `pnpm create knit`, finish the setup in the new folder:

```bash
cd my-knit-app
pnpm install
pnpm manage makemigrations --name initial
```

To write the files without installing, pass `--no-install` to either command.

## See also

- [What `startapp` writes](../cli.md#what-startapp-writes)
- [Getting started](../getting-started.md)
- [All error codes](index.md)
