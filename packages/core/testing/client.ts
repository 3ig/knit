/**
 * HTTP test client with a cookie jar.
 * Works against any running Knit server, e.g. the one `@nuxt/test-utils/e2e` starts.
 */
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
  /** Signs in through BetterAuth; subsequent requests carry the session cookie. */
  signIn(email: string, password: string): Promise<void>
  /** Signs out and clears the cookie jar. */
  signOut(): Promise<void>
  /** Current cookie header (for debugging). */
  readonly cookies: string
}

/**
 * Creates an HTTP client with a cookie jar for end-to-end tests. Requests send JSON, a same-origin
 * `Origin` header (so the CSRF guard accepts them) and don't follow redirects.
 * @param baseURL URL of a running Knit server, e.g. `url('/')` from `@nuxt/test-utils/e2e`.
 * @example
 * ```ts
 * const client = createTestClient(url('/'))
 * await client.signIn('admin@example.com', 'correct-horse-battery')
 * const res = await client.post('/api/r/comments', { postId: 1, body: 'Nice!' })
 * expect(res.status).toBe(201)
 * await client.signOut()
 * ```
 */
export function createTestClient(baseURL: string): TestClient {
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
    const headers: Record<string, string> = { origin, accept: 'application/json' }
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
    async signIn(email, password) {
      const res = await request<{ message?: string }>('POST', '/api/auth/sign-in/email', { email, password })
      if (res.status !== 200) throw knitError('KNIT_E1907', `[knit:testing] signIn failed (${res.status}): ${res.data?.message ?? ''}`)
    },
    async signOut() {
      await request('POST', '/api/auth/sign-out', {})
      jar.clear()
    },
    get cookies() {
      return [...jar].map(([k, v]) => `${k}=${v}`).join('; ')
    },
  }
}
