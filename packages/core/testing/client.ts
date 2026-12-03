/**
 * HTTP test client with a cookie jar.
 * Works against any running Knit server, e.g. the one `@nuxt/test-utils/e2e` starts.
 */
import { createHmac } from 'node:crypto'
import { knitError } from '../shared/errors'

/** A response from the test client. Errors are returned, not thrown. */
export interface TestResponse<T = unknown> {
  /** HTTP status code. */
  status: number
  /** Response headers. */
  headers: Headers
  /** The parsed JSON body, the raw text for other bodies, or `null` when empty. */
  data: T
}

/** HTTP client returned by `createTestClient()`. Paths are resolved against its base URL. */
export interface TestClient {
  /** Sends a GET request. */
  get<T = unknown>(path: string): Promise<TestResponse<T>>
  /** Sends a POST request with `body` as JSON. */
  post<T = unknown>(path: string, body?: unknown): Promise<TestResponse<T>>
  /** Sends a PATCH request with `body` as JSON. */
  patch<T = unknown>(path: string, body?: unknown): Promise<TestResponse<T>>
  /** Sends a PUT request with `body` as JSON. */
  put<T = unknown>(path: string, body?: unknown): Promise<TestResponse<T>>
  /** Sends a DELETE request, with `body` as JSON if given. */
  delete<T = unknown>(path: string, body?: unknown): Promise<TestResponse<T>>
  /**
   * Signs in through BetterAuth; subsequent requests carry the session cookie. For an account with
   * two-factor authentication, pass `totp` (the secret or `otpauth://` URI the test got when
   * enrolling; the current code is computed) or a `backupCode`.
   */
  signIn(email: string, password: string, options?: TestSignInOptions): Promise<void>
  /** Signs out and clears the cookie jar. */
  signOut(): Promise<void>
  /**
   * Makes `organizationId` the session's active organization (`null`: none), as the account menu's
   * switcher does; policies then see it as `ctx.organization`. Needs organizations on
   * (`NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED=true`) and a signed-in member of that organization.
   */
  switchOrganization(organizationId: string | null): Promise<void>
  /** Current cookie header (for debugging). */
  readonly cookies: string
}

/** Options for `createTestClient()`. */
export interface TestClientOptions {
  /** An API token: every request carries `Authorization: Bearer <token>`. */
  token?: string
  /** Extra headers for every request (they replace the defaults of the same name, `origin` included). */
  headers?: Record<string, string>
}

/** Options for `TestClient.signIn()` when the account uses two-factor authentication. */
export interface TestSignInOptions {
  /** The authenticator secret (base32) or the `otpauth://` URI from enrolment; the client computes the current code. */
  totp?: string
  /** One of the backup codes from enrolment, instead of `totp`. */
  backupCode?: string
}

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function base32Decode(input: string): Buffer {
  const clean = input.replace(/=+$/, '').replace(/\s+/g, '').toUpperCase()
  let bits = 0
  let value = 0
  const bytes: number[] = []
  for (const char of clean) {
    const index = BASE32.indexOf(char)
    if (index === -1) throw knitError('KNIT_E1907', `[knit:testing] "${char}" is not a base32 character in the TOTP secret.`)
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xFF)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

/**
 * The current 6-digit authenticator code (RFC 6238: HMAC-SHA1, 30-second steps) for a two-factor
 * secret, as an authenticator app would show it.
 * @param secret The base32 secret, or the `otpauth://` URI returned when enabling two-factor authentication.
 * @param time The moment to compute the code for, in milliseconds. Default: now.
 * @example
 * ```ts
 * const { data } = await client.post<{ totpURI: string }>('/api/auth/two-factor/enable', { password })
 * await client.post('/api/auth/two-factor/verify-totp', { code: totpCode(data.totpURI) })
 * ```
 */
export function totpCode(secret: string, time: number = Date.now()): string {
  const base32 = secret.startsWith('otpauth:') ? new URL(secret).searchParams.get('secret') ?? '' : secret
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(time / 1000 / 30)))
  const hmac = createHmac('sha1', base32Decode(base32)).update(counter).digest()
  const offset = hmac[hmac.length - 1]! & 0x0F
  const code = (hmac.readUInt32BE(offset) & 0x7FFFFFFF) % 1_000_000
  return String(code).padStart(6, '0')
}

/**
 * Creates an HTTP client with a cookie jar for end-to-end tests. Requests send JSON, a same-origin
 * `Origin` header (so the CSRF guard accepts them) and don't follow redirects.
 * @param baseURL URL of a running Knit server, e.g. `url('/')` from `@nuxt/test-utils/e2e`.
 * @param options `token`: an API token to send with every request; `headers`: extra headers.
 * @example
 * ```ts
 * const client = createTestClient(url('/'))
 * await client.signIn('admin@example.com', 'correct-horse-battery')
 * const res = await client.post('/api/r/comments', { postId: 1, body: 'Nice!' })
 * expect(res.status).toBe(201)
 * await client.signOut()
 *
 * // As a script would call the API, with an API token
 * const script = createTestClient(url('/'), { token })
 * ```
 */
export function createTestClient(baseURL: string, options: TestClientOptions = {}): TestClient {
  const jar = new Map<string, string>()
  const origin = new URL(baseURL).origin

  function storeCookies(headers: Headers): void {
    for (const raw of headers.getSetCookie()) {
      const [pair, ...attrs] = raw.split(';')
      const index = pair!.indexOf('=')
      const name = pair!.slice(0, index).trim()
      const value = pair!.slice(index + 1).trim()
      const expired = attrs.some(a => /max-age=0\b/i.test(a)) || value === ''
      if (expired) jar.delete(name)
      else jar.set(name, value)
    }
  }

  async function request<T>(method: string, path: string, body?: unknown): Promise<TestResponse<T>> {
    const headers: Record<string, string> = { origin, accept: 'application/json', ...options.headers }
    if (options.token) headers.authorization = `Bearer ${options.token}`
    if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ')
    if (body !== undefined) headers['content-type'] = 'application/json'
    const response = await fetch(new URL(path, baseURL), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'manual',
    })
    storeCookies(response.headers)
    const text = await response.text()
    let data: unknown = text
    try {
      data = text ? JSON.parse(text) : null
    }
    catch {
      // Non-JSON (e.g. HTML); return the raw text.
    }
    return { status: response.status, headers: response.headers, data: data as T }
  }

  return {
    get: path => request('GET', path),
    post: (path, body) => request('POST', path, body),
    patch: (path, body) => request('PATCH', path, body),
    put: (path, body) => request('PUT', path, body),
    delete: (path, body) => request('DELETE', path, body),
    async signIn(email, password, options = {}) {
      const res = await request<{ message?: string, twoFactorRedirect?: boolean }>('POST', '/api/auth/sign-in/email', { email, password })
      if (res.status !== 200) throw knitError('KNIT_E1907', `[knit:testing] signIn failed (${res.status}): ${res.data?.message ?? ''}`)
      if (!res.data?.twoFactorRedirect) return
      // The password was right; the account asks for its second factor.
      if (!options.totp && !options.backupCode) {
        throw knitError('KNIT_E1907', '[knit:testing] signIn needs a second factor: the account uses two-factor authentication. Pass { totp: secret } or { backupCode }.')
      }
      const second = options.backupCode
        ? await request<{ message?: string }>('POST', '/api/auth/two-factor/verify-backup-code', { code: options.backupCode })
        : await request<{ message?: string }>('POST', '/api/auth/two-factor/verify-totp', { code: totpCode(options.totp!) })
      if (second.status !== 200) throw knitError('KNIT_E1907', `[knit:testing] signIn failed at the two-factor step (${second.status}): ${second.data?.message ?? ''}`)
    },
    async signOut() {
      await request('POST', '/api/auth/sign-out', {})
      jar.clear()
    },
    async switchOrganization(organizationId) {
      const res = await request<{ message?: string }>('POST', '/api/auth/organization/set-active', { organizationId })
      if (res.status !== 200) throw knitError('KNIT_E1910', `[knit:testing] switchOrganization failed (${res.status}): ${res.data?.message ?? ''}`)
    },
    get cookies() {
      return [...jar].map(([k, v]) => `${k}=${v}`).join('; ')
    },
  }
}
