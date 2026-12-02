# KNIT_E1910: Switching organizations from a test failed

`switchOrganization()` on a test client from `createTestClient()` didn't get a successful answer.

## What you see

```text
[knit:testing] switchOrganization failed (404): Organizations are turned off (NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED=false).
```

The number is the HTTP status of `POST /api/auth/organization/set-active`. The text after it is the server's message, if it sent one.

## Why

The test client asks the real endpoint to make the organization the session's active one, and expects `200`. Common reasons for another status:

- **404**: organizations are off. The test server reads its settings from the environment when it starts, so set `NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED=true` before `setup()`.
- **401**: the client isn't signed in. Call `signIn()` first.
- **403** or **400**: the signed-in user isn't a member of that organization (create it as that user, or accept an invitation first), or the id is wrong.

## How to fix it

```ts
process.env.NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED = 'true'
await setup({ rootDir, server: true })

const ada = createTestClient(url('/'))
await ada.signIn('ada@example.com', 'correct-horse-battery')
const { data: org } = await ada.post<{ id: string }>('/api/auth/organization/create', { name: 'Acme', slug: 'acme' })
await ada.switchOrganization(org.id)
```

## See also

- [Organizations: testing](../organizations.md#testing)
- [All error codes](index.md)
