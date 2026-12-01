# KNIT_E2002: The command needs a terminal to ask

A `pnpm manage` command wanted to ask you something, but there is no terminal to answer it.

## What you see

```text
`createsuperuser` needs to ask for input, but there is no terminal. Pass --no-input with --email <address>, and set KNIT_SUPERUSER_PASSWORD.
```

or, with `--json`:

```text
--json prints only JSON, so it cannot ask for confirmation. Add --no-input (or --yes).
```

## Why

`createsuperuser`, `changepassword` and `flush` prompt for missing values or for confirmation. When standard input is not a terminal (CI, a pipe, a Docker build, a coding agent), nobody can answer, so the command stops with this message instead of waiting forever. `--json` is refused together with prompts for the same reason: its output must be one JSON document and nothing else.

## How to fix it

Pass `--no-input` (or `--yes`) and give the command everything it would have asked for:

```bash
# A superuser: email as a flag, password from the environment
KNIT_SUPERUSER_PASSWORD='correct-horse-battery' pnpm manage createsuperuser --no-input --email ada@example.com

# A new password
KNIT_NEW_PASSWORD='correct-horse-battery' pnpm manage changepassword ada@example.com --no-input

# Delete all rows without the confirmation question
pnpm manage flush --no-input
```

`--noinput` still works too. Add `--json` after `--no-input` when a script needs to read the result.

## See also

- [Output for scripts and agents](../cli.md#output-for-scripts-and-agents)
- [`manage` CLI: data and users](../cli.md#data-and-users)
- [All error codes](index.md)
