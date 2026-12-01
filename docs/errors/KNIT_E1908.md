# KNIT_E1908: Staff must set up two-factor authentication

A staff user or superuser who hasn't turned on two-factor authentication tried to use the admin while the site requires it for staff.

## What you see

In the browser, the admin sends you to **Account security** (`/accounts/security?enrol=1`) instead of opening. A request to the admin API answers:

```text
403 Two-factor authentication is required for staff: set it up at /accounts/security.
```

## Why

The site runs with `NUXT_KNIT_AUTH_TWO_FACTOR=staff`. In that mode, staff and superusers must enrol in two-factor authentication (an authenticator app) before the admin lets them in, both the admin pages and every `/api/_admin` request. Users without the `staff` or `admin` role are not affected.

## How to fix it

- **As the user:** open `/accounts/security`, choose **Turn on two-factor authentication**, scan the QR code with an authenticator app, enter the code it shows and keep the backup codes. Then open `/admin` again.
- **As a developer:** if staff shouldn't need it on this site, use `NUXT_KNIT_AUTH_TWO_FACTOR=optional`. `pnpm manage check --deploy` recommends `staff` for production.
- **In an end-to-end test:** enrol the user first (see the example in [Testing](../testing.md)), then sign in with `client.signIn(email, password, { totp })`.

## See also

- [Auth & permissions: sign-in options](../auth.md#sign-in-options)
- [All error codes](index.md)
