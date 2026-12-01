# KNIT_E2003: An environment variable is required with --no-input

A command run with `--no-input` needs a password, and the environment variable that holds it is not set.

## What you see

```text
KNIT_SUPERUSER_PASSWORD must be set with --no-input.
```

or

```text
KNIT_NEW_PASSWORD must be set with --no-input.
```

## Why

With `--no-input` (or `--yes`), `createsuperuser` and `changepassword` never prompt. Passwords are not accepted as command-line flags, because flags end up in shell history and process lists, so they are read from the environment instead:

| Command | Variable |
| --- | --- |
| `pnpm manage createsuperuser --no-input --email <address>` | `KNIT_SUPERUSER_PASSWORD` |
| `pnpm manage changepassword <email> --no-input` | `KNIT_NEW_PASSWORD` |

An empty value counts as not set.

## How to fix it

Set the variable for the command:

```bash
KNIT_SUPERUSER_PASSWORD='correct-horse-battery' pnpm manage createsuperuser --no-input --email ada@example.com
```

In CI, read it from a secret:

```yaml [.github/workflows/deploy.yml]
- run: pnpm manage createsuperuser --no-input --email admin@example.com
  env:
    KNIT_SUPERUSER_PASSWORD: ${{ secrets.ADMIN_PASSWORD }}
```

The password must be at least 8 characters. If you have a terminal, leave out `--no-input` and the command asks for it instead.

## See also

- [`manage` CLI: data and users](../cli.md#data-and-users)
- [Output for scripts and agents](../cli.md#output-for-scripts-and-agents)
- [All error codes](index.md)
