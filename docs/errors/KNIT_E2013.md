# KNIT_E2013: There are uncommitted changes

`pnpm manage upgrade` won't start while the project has uncommitted changes.

## What you see

```text
There are uncommitted changes. Commit or stash them first, so the upgrade is one diff you can review and undo (or pass --force).
```

## Why

An upgrade bumps packages, rewrites files with codemods, replaces template files and may add a migration. On a clean tree, all of that is one diff: you can read it with `git diff`, and undo it with `git checkout .` if something looks wrong. Mixed with your own work, the two are hard to tell apart.

## How to fix it

Commit or stash your work, then run the upgrade:

```bash
git stash            # or: git commit -am "…"
pnpm manage upgrade
git stash pop        # after reviewing the upgrade
```

To see what the upgrade would do without changing anything, use `--dry-run` (it works with uncommitted changes). If you know what you're doing, `--force` skips the check.

## See also

- [Upgrading](../upgrading.md)
- [All error codes](index.md)
