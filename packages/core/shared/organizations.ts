/**
 * Organizations as the pages and `useOrganization()` see them (JSON from `/api/auth/organization/*`:
 * dates arrive as ISO strings). No imports: the browser and the server both use it.
 */

/** The roles a member can have, most powerful first. `owner`s may delete the organization; `owner`s and `admin`s manage members and invitations. */
export const ORGANIZATION_ROLES = ['owner', 'admin', 'member'] as const

/** One of `ORGANIZATION_ROLES`. */
export type OrganizationRole = typeof ORGANIZATION_ROLES[number]

/** The tables of the organization feature (the admin lists them only while it is on). */
export const ORGANIZATION_TABLES: ReadonlySet<string> = new Set(['auth_organization', 'auth_member', 'auth_invitation'])

/** An organization the user belongs to. */
export interface OrganizationSummary {
  id: string
  name: string
  slug: string
  logo?: string | null
  createdAt: string
}

/** A member of an organization, with their account. */
export interface OrganizationMember {
  id: string
  organizationId: string
  userId: string
  /** `owner`, `admin` or `member` (comma-separated for several). */
  role: string
  createdAt: string
  user: { id: string, name: string, email: string, image?: string | null }
}

/** An invitation to join an organization. */
export interface OrganizationInvitation {
  id: string
  organizationId: string
  email: string
  role: string
  /** `pending`, `accepted`, `rejected` or `canceled`. */
  status: string
  expiresAt: string
  inviterId: string
}

/** An organization with its members and invitations (`GET /api/auth/organization/get-full-organization`). */
export interface FullOrganization extends OrganizationSummary {
  members: OrganizationMember[]
  invitations: OrganizationInvitation[]
}

/** An invitation as its recipient sees it (`GET /api/auth/organization/get-invitation`). */
export interface InvitationDetail extends OrganizationInvitation {
  organizationName: string
  organizationSlug: string
  inviterEmail: string
}

/** True when `role` (one role, or several comma-separated) includes one of `roles`. */
export function memberHasRole(role: string | null | undefined, ...roles: string[]): boolean {
  return (role ?? '').split(',').map(r => r.trim()).some(r => r !== '' && roles.includes(r))
}

/** A URL-safe slug from an organization name: `Acme Inc.` → `acme-inc`. */
export function organizationSlug(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
}
