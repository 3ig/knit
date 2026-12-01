# KNIT_E2101: create-knit got an option it doesn't know

`pnpm create knit` was given a flag it doesn't support, or more than one folder name.

## What you see

```text
Error: Unknown option --example

Usage: pnpm create knit [dir] [--examples | --no-examples] [--no-install] [--no-git]
…
```

or

```text
Error: Unexpected argument blog
```

## Why

`pnpm create knit` takes at most one positional argument, the folder to create, and these options:

| Option | What it does |
| --- | --- |
| `--examples` | Include the example blog and dashboard apps |
| `--no-examples` | Start empty, with just the core layer |
| `--no-install` | Only write the files; skip `pnpm install` and the initial migration |
| `--no-git` | Don't run `git init` and make the first commit |
| `-h`, `--help` | Print the usage and exit |

Anything else starting with `-` is an unknown option. A second word without a dash is an unexpected argument. That often means a folder name with a space in it that wasn't quoted.

## How to fix it

Fix the spelling, or quote the folder name:

```bash
pnpm create knit my-app --no-examples
pnpm create knit "my app"
```

The usage printed under the error lists the options of the version you are running.

Options for `pnpm manage` commands (such as `--name` or `--json`) don't belong here. Run those inside the new project afterwards.

## See also

- [Getting started](../getting-started.md)
- [All error codes](index.md)
