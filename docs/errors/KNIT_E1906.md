# KNIT_E1906: The password was not accepted

`pnpm manage createsuperuser` or `pnpm manage changepassword` refused the new password.

## What you see

```text
Password must be at least 8 characters.
```

or, after typing it twice:

```text
Passwords didn't match.
```

## Why

Both commands require a password of at least 8 characters, the same minimum sign-up uses. When they prompt, they ask for the password twice and stop if the two entries differ. With `--no-input`, the password comes from an environment variable (`KNIT_SUPERUSER_PASSWORD` for `createsuperuser`, `KNIT_NEW_PASSWORD` for `changepassword`), and the length check applies to it too. A value that is too short often means the variable was cut off by shell quoting, for example a password containing `$` in double quotes.

## How to fix it

Run the command again and type a password of 8 characters or more, the same way both times:

```bash
pnpm manage changepassword ada@example.com
```

Without a terminal, set the variable in single quotes so the shell leaves it alone:

```bash
KNIT_SUPERUSER_PASSWORD='correct-horse-battery' pnpm manage createsuperuser --no-input --email ada@example.com
KNIT_NEW_PASSWORD='correct-horse-battery' pnpm manage changepassword ada@example.com --no-input
```

## See also

- [`manage` CLI: data and users](../cli.md#data-and-users)
- [Output for scripts and agents](../cli.md#output-for-scripts-and-agents)
- [All error codes](index.md)
