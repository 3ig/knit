# KNIT_E1909: This sign-in method is turned off

A request reached a sign-in route whose feature the site's settings turn off.

## What you see

A `404` from one of BetterAuth's routes under `/api/auth`, with one of these messages:

```text
Sign-in with "github" is not enabled.
Passkeys are turned off (NUXT_KNIT_AUTH_PASSKEYS=false).
Two-factor authentication is turned off (NUXT_KNIT_AUTH_TWO_FACTOR=off).
Email one-time codes are not enabled.
Organizations are turned off (NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED=false).
```

## Why

Knit always registers BetterAuth's provider, two-factor, passkey and organization plugins, so the types of a session never depend on settings. The routes of a feature that is off answer `404` instead:

- `/api/auth/sign-in/social` and `/api/auth/link-social` with a provider that has no client id and secret (`NUXT_KNIT_AUTH_PROVIDERS_<ID>_CLIENT_ID` and `_CLIENT_SECRET`), or `oidc` without `NUXT_KNIT_AUTH_OIDC_DISCOVERY_URL` and `NUXT_KNIT_AUTH_OIDC_CLIENT_ID`.
- `/api/auth/passkey/*` with `NUXT_KNIT_AUTH_PASSKEYS=false`.
- The routes that set up two-factor authentication with `NUXT_KNIT_AUTH_TWO_FACTOR=off`. Verifying a code and turning two-factor off keep working, so users who enrolled earlier can still sign in.
- `/api/auth/two-factor/send-otp` and `verify-otp`: Knit uses authenticator apps and backup codes, not codes by email.
- `/api/auth/organization/*` while `NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED` is not `true` (see [Organizations](../organizations.md)).

The sign-in pages ask `GET /api/_knit/auth/options` what is enabled and only show those buttons, so this usually means a hand-written client or an outdated page.

## How to fix it

Turn the feature on in the settings (see [Configuration](../configuration.md), group **Sign-in**) and restart the server, or stop calling the route. `pnpm -s manage describe --section settings` lists the enabled sign-in methods.

## See also

- [Auth & permissions: sign-in options](../auth.md#sign-in-options)
- [All error codes](index.md)
