# KNIT_E1905: No user with that email

`pnpm manage changepassword` was given an email address that no user has.

## What you see

```text
No user with email "ada@exmaple.com".
```

## Why

`changepassword <email>` looks the user up by the exact email address in the project database. The comparison is exact, so a typo, an extra character or a different capitalisation doesn't match. The user may also live in another database: the CLI reads `apps/web/.env`, so if `DATABASE_URL` or `NUXT_KNIT_DATA_DIR` differ between your shell and the server, you are looking in the wrong place.

## How to fix it

Check the address. To list the users the CLI can see, run a query in the shell:

```bash
pnpm manage dbshell -c "select email, role from \"user\""
```

If the user doesn't exist yet, create them. For an admin:

```bash
pnpm manage createsuperuser --email ada@example.com
```

Then run `changepassword` again with the exact address:

```bash
pnpm manage changepassword ada@example.com
```

## See also

- [`manage` CLI: data and users](../cli.md#data-and-users)
- [Auth & permissions](../auth.md)
- [All error codes](index.md)
