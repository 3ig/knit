# KNIT_E2102: The project folder is not empty

`pnpm create knit` was pointed at a folder that already has files in it.

## What you see

```text
Error: my-app already exists and is not empty.
```

## Why

`pnpm create knit [dir]` copies a whole project into the folder: `package.json`, `apps/web`, `layers/`, configuration files and more. To avoid overwriting your files, it only writes into a folder that doesn't exist yet or is completely empty. Hidden files count, so a folder with only `.git` or `.DS_Store` in it is not empty. When you don't pass a folder, it asks for one, and the default is `my-knit-app`.

## How to fix it

Pick a new folder name:

```bash
pnpm create knit my-new-app
```

Or create the project next to the existing folder and move what you need across. If the folder holds only something you don't need, such as a project from an earlier failed run, delete it and run the command again.

To add Knit to a folder you already have, such as a fresh git clone, create the project in a temporary folder and copy its files in:

```bash
pnpm create knit /tmp/knit-app --no-install --no-git
cp -R /tmp/knit-app/. ./my-repo/
```

Then run `pnpm install` and `pnpm manage makemigrations --name initial` in `my-repo`.

## See also

- [Getting started](../getting-started.md)
- [All error codes](index.md)
