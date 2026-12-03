/**
 * Sign-in settings: provider pairs, OpenID Connect, two-factor mode and passkeys are validated like
 * every other setting, and decide the public options, the refused routes and the CSP.
 */
import { describe, expect, it } from 'vitest'
import { enabledSignInMethods, parseKnitConfig, runtimeConfigDefaults } from '../../shared/config-schema'
import { needsTwoFactorEnrolment, safeRedirectPath } from '../../shared/sign-in'
import { authRoutePath, isRefusedAdminRoute, refusedAuthRoute, routeNamesProvider, signInCspSources, signInOptionsFrom } from '../../server/lib/sign-in'
import { totpCode } from '../../testing/client'

/** `runtimeConfigDefaults()` with `knit.auth` overrides, the way Nuxt hands it to the server. */
function withAuth(auth: Record<string, unknown>): unknown {
  const config = runtimeConfigDefaults()
  return { ...config, knit: { ...config.knit, auth: { ...config.knit.auth, ...auth } } }
}
const providers = (overrides: Record<string, { clientId?: string, clientSecret?: string }>) => {
  const base = runtimeConfigDefaults().knit.auth.providers
  return Object.fromEntries(Object.entries(base).map(([id, value]) => [id, { ...value, ...overrides[id] }]))
}
const parse = (source: unknown) => parseKnitConfig(source, { production: false })
const errors = (source: unknown) => parse(source).problems.filter(p => p.level === 'error')

describe('sign-in settings', () => {
  it('default to password sign-in, optional two-factor and passkeys', () => {
    const { config, problems } = parse(runtimeConfigDefaults())
    expect(problems).toEqual([])
    expect(config.knit.auth.twoFactor).toBe('optional')
    expect(config.knit.auth.passkeys).toBe(true)
    expect(enabledSignInMethods(config)).toEqual(['password', 'two-factor (optional)', 'passkeys'])
    expect(signInOptionsFrom(config)).toEqual({ providers: [], oidc: null, twoFactor: 'optional', passkeys: true, organizations: false, apiTokens: false })
  })

  it('enable a provider only with both its client id and secret', () => {
    const { config, problems } = parse(withAuth({ providers: providers({ github: { clientId: 'id', clientSecret: 'secret' } }) }))
    expect(problems).toEqual([])
    expect(signInOptionsFrom(config).providers).toEqual([{ id: 'github', label: 'GitHub', icon: 'i-lucide-github' }])
    expect(enabledSignInMethods(config)).toContain('github')
  })

  it('report a client id without its secret (and the reverse) as KNIT_E1002, without printing the secret', () => {
    const [missingSecret] = errors(withAuth({ providers: providers({ google: { clientId: 'id' } }) }))
    expect(missingSecret).toMatchObject({ code: 'KNIT_E1002', env: 'NUXT_KNIT_AUTH_PROVIDERS_GOOGLE_CLIENT_SECRET' })
    const [missingId] = errors(withAuth({ providers: providers({ discord: { clientSecret: 'hunter2' } }) }))
    expect(missingId).toMatchObject({ code: 'KNIT_E1002', env: 'NUXT_KNIT_AUTH_PROVIDERS_DISCORD_CLIENT_ID' })
    expect(missingId?.message).not.toContain('hunter2')
  })

  it('need a discovery URL and a client id for OpenID Connect', () => {
    const oidc = { discoveryUrl: 'https://id.example.com/.well-known/openid-configuration', clientId: 'knit', clientSecret: 's', label: 'Acme SSO' }
    const { config, problems } = parse(withAuth({ oidc }))
    expect(problems).toEqual([])
    expect(signInOptionsFrom(config).oidc).toEqual({ label: 'Acme SSO' })
    expect(errors(withAuth({ oidc: { ...oidc, clientId: '' } }))[0]?.env).toBe('NUXT_KNIT_AUTH_OIDC_CLIENT_ID')
    expect(errors(withAuth({ oidc: { ...oidc, discoveryUrl: '' } }))[0]?.env).toBe('NUXT_KNIT_AUTH_OIDC_DISCOVERY_URL')
    expect(errors(withAuth({ oidc: { ...oidc, discoveryUrl: 'id.example.com' } }))[0]).toMatchObject({ code: 'KNIT_E1001', env: 'NUXT_KNIT_AUTH_OIDC_DISCOVERY_URL' })
  })

  it('check the two-factor mode and the passkeys switch', () => {
    expect(parse(withAuth({ twoFactor: 'STAFF', passkeys: 'off' })).config.knit.auth).toMatchObject({ twoFactor: 'staff', passkeys: false })
    expect(errors(withAuth({ twoFactor: 'required' }))[0]).toMatchObject({ code: 'KNIT_E1001', env: 'NUXT_KNIT_AUTH_TWO_FACTOR' })
    expect(errors(withAuth({ passkeys: 'maybe' }))[0]?.env).toBe('NUXT_KNIT_AUTH_PASSKEYS')
  })

  it('default organizations to off, with users allowed to create them, `owner` creators, 48-hour invitations and 100 members', () => {
    const { config } = parse(runtimeConfigDefaults())
    expect(config.knit.auth.organizations).toEqual({ enabled: false, allowUserToCreate: true, creatorRole: 'owner', invitationExpiresIn: 172_800, membershipLimit: 100 })
  })

  it('check the organization settings', () => {
    const organizations = (values: Record<string, unknown>) => withAuth({ organizations: { ...runtimeConfigDefaults().knit.auth.organizations, ...values } })
    const { config, problems } = parse(organizations({ enabled: 'true', allowUserToCreate: 'false', creatorRole: 'OWNER', invitationExpiresIn: '3600', membershipLimit: '5' }))
    expect(problems).toEqual([])
    expect(config.knit.auth.organizations).toEqual({ enabled: true, allowUserToCreate: false, creatorRole: 'owner', invitationExpiresIn: 3600, membershipLimit: 5 })
    expect(signInOptionsFrom(config).organizations).toBe(true)
    expect(errors(organizations({ creatorRole: 'member' }))[0]).toMatchObject({ code: 'KNIT_E1001', env: 'NUXT_KNIT_AUTH_ORGANIZATIONS_CREATOR_ROLE' })
    // `admin` was a choice in 0.8.0: refused with the reason, and the creator stays owner.
    const refused = parse(organizations({ creatorRole: 'admin' }))
    expect(refused.problems.filter(p => p.level === 'error')).toHaveLength(1)
    expect(refused.problems[0]).toMatchObject({ code: 'KNIT_E1001', env: 'NUXT_KNIT_AUTH_ORGANIZATIONS_CREATOR_ROLE' })
    expect(refused.problems[0]?.message).toMatch(/must be owner: with `admin` the creator could not delete the organization/)
    expect(refused.config.knit.auth.organizations.creatorRole).toBe('owner')
    expect(errors(organizations({ invitationExpiresIn: '10' }))[0]?.env).toBe('NUXT_KNIT_AUTH_ORGANIZATIONS_INVITATION_EXPIRES_IN')
    expect(errors(organizations({ membershipLimit: '0' }))[0]?.env).toBe('NUXT_KNIT_AUTH_ORGANIZATIONS_MEMBERSHIP_LIMIT')
    expect(errors(organizations({ enabled: 'perhaps' }))[0]?.env).toBe('NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED')
  })
})

describe('sign-in routes and headers', () => {
  const options = signInOptionsFrom(parse(withAuth({ providers: providers({ github: { clientId: 'id', clientSecret: 'secret' } }), twoFactor: 'off', passkeys: false })).config)

  it('refuse the routes of features that are off', () => {
    expect(refusedAuthRoute('/passkey/generate-register-options', options)).toMatch(/Passkeys are turned off/)
    expect(refusedAuthRoute('/two-factor/enable', options)).toMatch(/turned off/)
    expect(refusedAuthRoute('/two-factor/send-otp', { ...options, twoFactor: 'optional' })).toMatch(/one-time codes/)
    expect(refusedAuthRoute('/sign-in/social', options, 'google')).toMatch(/"google" is not enabled/)
    expect(refusedAuthRoute('/sign-in/social', options, 'oidc')).toMatch(/not enabled/)
    expect(refusedAuthRoute('/organization/create', options)).toMatch(/Organizations are turned off/)
    expect(refusedAuthRoute('/organization/accept-invitation', options)).toMatch(/NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED/)
    expect(refusedAuthRoute('/organization/create', { ...options, organizations: true })).toBeNull()
  })

  it('match the path BetterAuth routes, and refuse a path that parsing would rewrite', () => {
    expect(authRoutePath('/api/auth/organization/create')).toBe('/organization/create')
    expect(authRoutePath('/api/auth/organization/list?x=/./')).toBe('/organization/list')
    expect(authRoutePath('/api/auth/reset-password/tok_en-1~2')).toBe('/reset-password/tok_en-1~2')
    expect(authRoutePath('/api/auth')).toBe('')
    for (const path of [
      '/api/auth/./organization/create',
      '/api/auth/x/../organization/create',
      '/api/auth/%2e/admin/list-users',
      '/api/auth/x/%2E%2e/admin/list-users',
      '/api/auth//admin/list-users',
      '/api/auth/\\admin/list-users',
      '/api/auth/admin\\list-users',
      '/api/auth/admin/list-users/.',
      '/api/auth/ad%6din/list-users',
      '/api/auth/admin%2Flist-users',
      '/api/auth/admin/%zz',
      '/api/auth/admin/list\tusers',
      '//api/auth/admin/list-users',
      '/api/other/../auth/admin/list-users',
      '/api/authx/admin/list-users',
      'api/auth/admin/list-users',
    ]) expect(authRoutePath(path), path).toBeNull()
  })

  it('refuse a route however its case or trailing slash is written', () => {
    expect(refusedAuthRoute('/Organization/create', options)).toMatch(/Organizations are turned off/)
    expect(refusedAuthRoute('/organization', options)).toMatch(/Organizations are turned off/)
    expect(refusedAuthRoute('/two-factor/enable/', options)).toMatch(/turned off/)
    expect(refusedAuthRoute('/PASSKEY/verify-registration', options)).toMatch(/Passkeys are turned off/)
    expect(routeNamesProvider('/sign-in/social/')).toBe(true)
    expect(isRefusedAdminRoute('/admin/list-users')).toBe(true)
    expect(isRefusedAdminRoute('/Admin/set-role/')).toBe(true)
    expect(isRefusedAdminRoute('/admin')).toBe(true)
    expect(isRefusedAdminRoute('/admin/stop-impersonating')).toBe(false)
    expect(isRefusedAdminRoute('/administrators')).toBe(false)
  })

  it('let the rest through, including the code step of users who enrolled earlier', () => {
    expect(refusedAuthRoute('/sign-in/social', options, 'github')).toBeNull()
    expect(refusedAuthRoute('/two-factor/verify-totp', options)).toBeNull()
    expect(refusedAuthRoute('/two-factor/disable', options)).toBeNull()
    expect(refusedAuthRoute('/sign-in/email', options)).toBeNull()
  })

  it('add the enabled providers\' avatar hosts to img-src', () => {
    const config = parse(withAuth({ providers: providers({ github: { clientId: 'a', clientSecret: 'b' }, google: { clientId: 'c', clientSecret: 'd' } }) })).config
    expect(signInCspSources(config)).toBe('img-src https://avatars.githubusercontent.com https://lh3.googleusercontent.com')
    expect(signInCspSources(parse(runtimeConfigDefaults()).config)).toBe('')
  })

  it('require enrolment only of staff in `staff` mode', () => {
    expect(needsTwoFactorEnrolment('staff', { twoFactorEnabled: false }, true)).toBe(true)
    expect(needsTwoFactorEnrolment('staff', { twoFactorEnabled: true }, true)).toBe(false)
    expect(needsTwoFactorEnrolment('staff', { twoFactorEnabled: false }, false)).toBe(false)
    expect(needsTwoFactorEnrolment('optional', { twoFactorEnabled: false }, true)).toBe(false)
  })
})

describe('totpCode', () => {
  it('matches the RFC 6238 test vectors (SHA-1, 6 digits)', () => {
    // RFC 6238 appendix B: the ASCII secret "12345678901234567890", base32-encoded.
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
    expect(totpCode(secret, 59_000)).toBe('287082')
    expect(totpCode(secret, 1_111_111_109_000)).toBe('081804')
    expect(totpCode(`otpauth://totp/Knit:ada?secret=${secret}&issuer=Knit`, 1_234_567_890_000)).toBe('005924')
  })
})

describe('auth route guards', () => {
  it('serves none of BetterAuth\'s admin routes over HTTP, except stopping an impersonation', async () => {
    const { isRefusedAdminRoute } = await import('../../server/lib/sign-in')
    expect(isRefusedAdminRoute('/admin/set-role')).toBe(true)
    expect(isRefusedAdminRoute('/admin/impersonate-user')).toBe(true)
    expect(isRefusedAdminRoute('/admin/stop-impersonating')).toBe(false)
    expect(isRefusedAdminRoute('/sign-in/email')).toBe(false)
  })

  it('takes the client IP from the proxy\'s own X-Forwarded-For entry, not the client\'s', async () => {
    const { clientIp } = await import('../../server/lib/sign-in')
    expect(clientIp('6.6.6.6, 203.0.113.7', '10.0.0.2', true)).toBe('203.0.113.7')
    expect(clientIp('6.6.6.6, 203.0.113.7', '10.0.0.2', false)).toBe('10.0.0.2')
    expect(clientIp(undefined, '10.0.0.2', true)).toBe('10.0.0.2')
  })
})

describe('safeRedirectPath (accountsSafeRedirect)', () => {
  it('keeps a path on this site', () => {
    expect(safeRedirectPath('/admin/posts?page=2#top', '/fallback')).toBe('/admin/posts?page=2#top')
    expect(safeRedirectPath('/', '/fallback')).toBe('/')
  })

  it('refuses anything a browser would take to another site', () => {
    for (const target of ['https://evil.example', '//evil.example', '/\\evil.example', '/\\/evil.example', '/ok\\..\\..//evil.example', '\\\\evil.example', 'evil', '', undefined, ['/a'], 3]) {
      expect(safeRedirectPath(target, '/fallback'), String(target)).toBe('/fallback')
    }
  })
})
