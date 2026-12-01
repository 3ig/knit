# KNIT_E1907: Signing in from a test failed

`signIn()` on a test client from `createTestClient()` didn't get a successful answer.

## What you see

```text
[knit:testing] signIn failed (401): Invalid email or password
```

The number is the HTTP status of `POST /api/auth/sign-in/email`. The text after it is the server's message, if it sent one.

## Why

The test client posts the email and password to the real sign-in endpoint and expects `200`. Common reasons for another status:

- **401**: the user doesn't exist in the test server's database, or the password is wrong. An end-to-end test usually starts with an empty `memory://` database, so the user has to be created first.
- **403**: `NUXT_BETTER_AUTH_REQUIRE_EMAIL_VERIFICATION=true` and the user's email isn't verified.
- **429**: sign-in is rate-limited, and a test suite that signs in often hits the limit.

## How to fix it

Create the user before you sign in, for example the first admin through the setup API:

```ts [apps/web/test/e2e/admin.test.ts]
Object.assign(process.env, {
  NUXT_KNIT_DATA_DIR: 'memory://',
  NUXT_KNIT_AUTO_MIGRATE: 'always',
  NUXT_KNIT_ALLOW_SETUP: 'always',
  NUXT_BETTER_AUTH_RATE_LIMIT: 'false',
})

const admin = createTestClient(url('/'))
await admin.post('/api/_knit/setup', { name: 'Ada', email: 'ada@example.com', password: 'correct-horse-battery' })
await admin.signIn('ada@example.com', 'correct-horse-battery')
```

Set the environment before `setup()` boots the server. Check `res.status` of the call that created the user: if it failed, the sign-in fails too.

## See also

- [Testing](../testing.md)
- [Auth & permissions](../auth.md)
- [All error codes](index.md)
