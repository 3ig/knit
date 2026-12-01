# KNIT_E1111: Knit package versions differ

The project resolves more than one version of the Knit packages.

## What you see

A warning from `pnpm manage check`:

```text
Knit versions differ: 0.5.0 (@knit-framework/cli, @knit-framework/core in apps/web); 0.4.2 (@knit-framework/core in layers/shop)
  → Run `pnpm up "@knit-framework/*" --latest` so every package uses the same version (docs/upgrading.md).
```

## Why

`check` reads the version of `@knit-framework/cli` at the project root, and of `@knit-framework/core` as the app and each of your layers resolve it. They should all be the same. Each layer has its own `package.json`, so upgrading the app alone can leave a layer on the old version.

With two versions installed, the CLI and the server can disagree: `makemigrations` may see a different core schema than the server runs, and a layer can import a type or helper that the running core doesn't have.

## How to fix it

Upgrade every Knit package in every workspace package to the same version:

```bash
pnpm up -r "@knit-framework/*" --latest
pnpm install
pnpm manage check
```

If a layer pins an exact version in its `package.json`, update that line by hand. After upgrading, read the release notes for the versions you skipped and create a migration if core tables changed:

```bash
pnpm manage makemigrations
```

## See also

- [Upgrading: the upgrade, step by step](../upgrading.md#one-command-pnpm-manage-upgrade)
- [All error codes](index.md)
