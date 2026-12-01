# KNIT_E2014: The Knit version could not be found

`pnpm manage upgrade` couldn't look up the target version, or couldn't download that version's project template.

## What you see

```text
Could not find the latest Knit version on npm (`pnpm view @knit-framework/core version` failed). Check your network, or pass a version: pnpm manage upgrade 0.6.0.
```

or

```text
Could not download the project template of Knit 0.6.0 (create-knit@0.6.0). Check your network and that the version exists: npm view create-knit versions.
```

## Why

Without a version argument, `upgrade` asks the npm registry for the newest `@knit-framework/core`. After bumping the packages it downloads the matching `create-knit` package, which carries the project template (skills, `llms.txt`, MCP configs) it compares your files with. Both need the registry: they fail offline, behind a proxy pnpm and npm aren't configured for, or when the version doesn't exist.

## How to fix it

Check that the registry answers and the version exists:

```bash
pnpm view @knit-framework/core versions
npm view create-knit versions
```

Then pass the version explicitly:

```bash
pnpm manage upgrade 0.6.0
```

If only the template download failed, the rest of the upgrade (packages, codemods, migration) has already run; the template files are listed under "Left to do". Run `pnpm manage upgrade` again once the network works: it is safe to repeat.

## See also

- [Upgrading](../upgrading.md)
- [All error codes](index.md)
