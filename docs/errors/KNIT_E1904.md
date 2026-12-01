# KNIT_E1904: A user with that email already exists

`pnpm manage createsuperuser` was given an email address that already belongs to a user.

## What you see

```text
A user with email "ada@example.com" already exists.
```

## Why

`createsuperuser` creates a **new** user with the `admin` role. Before creating it, the command looks the email up in the `user` table and stops if a row exists, so it never changes an existing account. This happens when you run the command twice, for example in a setup script or after the first admin was created through the setup page at `/admin`, or when the person already signed up at `/accounts/signup`.

## How to fix it

Use another email address, or work with the existing user:

- To set a new password for that user, run `changepassword`:

  ```bash
  pnpm manage changepassword ada@example.com
  ```

- To make an existing user a superuser, sign in as an admin, open the user at **`/admin/auth`** and turn on superuser status.

In scripts that may run more than once, treat this error as "already done", or check first with `pnpm manage check`, which reports whether an admin user exists.

## See also

- [Users, staff and superusers](../auth.md#users-staff-and-superusers)
- [`manage` CLI: data and users](../cli.md#data-and-users)
- [All error codes](index.md)
