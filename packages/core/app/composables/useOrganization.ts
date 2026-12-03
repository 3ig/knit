import type { FullOrganization, InvitationDetail, OrganizationRole, OrganizationSummary } from '../../shared/organizations'

/**
 * Organizations of the signed-in user: the active one, the list, and the actions (switch, create,
 * invite, change roles, remove, leave, delete, accept or decline an invitation). A thin layer over
 * BetterAuth's organization client (`useAuth().client.organization`): actions return its
 * `{ data, error }`, reads throw on failure. Needs `NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED=true`
 * (otherwise every call answers 404); `useSignInOptions().organizations` says whether it is on.
 * Call it in `<script setup>` (or before the first `await` of a composable).
 * @example
 * ```ts
 * const { organizations, activeOrganization, refresh, setActive } = useOrganization()
 * await refresh()
 * // <USelect :items="organizations" value-key="id" label-key="name" @update:model-value="setActive" />
 * ```
 * @experimental
 */
export function useOrganization() {
  const { client, session, fetchSession } = useAuth()
  // Reads go through the request's fetch, so they carry the cookies during SSR too.
  const requestFetch = useRequestFetch()

  /** The user's organizations, as of the last `refresh()`. */
  const organizations = useState<OrganizationSummary[]>('knit:organizations', () => [])
  /** The session's active organization id (policies scope rows with it), or `null`. */
  const activeOrganizationId = computed<string | null>(() => session.value?.activeOrganizationId ?? null)
  /** The active organization, once `refresh()` has loaded the list. */
  const activeOrganization = computed(() => organizations.value.find(o => o.id === activeOrganizationId.value) ?? null)

  /** Reloads the user's organizations into `organizations`. */
  async function refresh(): Promise<OrganizationSummary[]> {
    organizations.value = await requestFetch<OrganizationSummary[]>('/api/auth/organization/list')
    return organizations.value
  }

  /** Makes `organizationId` the session's active organization (`null`: none). */
  async function setActive(organizationId: string | null) {
    const result = await client.organization.setActive({ organizationId })
    if (!result.error) await fetchSession()
    return result
  }

  /** Creates an organization; the creator becomes its owner (`knit.auth.organizations.creatorRole`) and it becomes active. */
  async function create(name: string, slug: string) {
    const result = await client.organization.create({ name, slug })
    if (!result.error) await Promise.all([refresh(), fetchSession()])
    return result
  }

  /** An organization with its members and pending invitations (members only). */
  function getFull(organizationId: string): Promise<FullOrganization> {
    return requestFetch<FullOrganization>('/api/auth/organization/get-full-organization', { query: { organizationId } })
  }

  /** Invites `email` with `role`; they get an email linking to `/accounts/invitations/<id>`. Owners and admins only. */
  function invite(organizationId: string, email: string, role: OrganizationRole = 'member') {
    return client.organization.inviteMember({ organizationId, email, role })
  }

  /** Withdraws a pending invitation. */
  function cancelInvitation(invitationId: string) {
    return client.organization.cancelInvitation({ invitationId })
  }

  /** Changes a member's role. */
  function updateMemberRole(organizationId: string, memberId: string, role: OrganizationRole) {
    return client.organization.updateMemberRole({ organizationId, memberId, role })
  }

  /** Removes a member (by member id or email). */
  function removeMember(organizationId: string, memberIdOrEmail: string) {
    return client.organization.removeMember({ organizationId, memberIdOrEmail })
  }

  /** Leaves an organization (its only owner can't). */
  async function leave(organizationId: string) {
    const result = await client.organization.leave({ organizationId })
    if (!result.error) await Promise.all([refresh(), fetchSession()])
    return result
  }

  /** Deletes an organization with its memberships and invitations. Owners only. */
  async function remove(organizationId: string) {
    const result = await client.organization.delete({ organizationId })
    if (!result.error) await Promise.all([refresh(), fetchSession()])
    return result
  }

  /** An invitation addressed to the signed-in user. */
  function getInvitation(invitationId: string): Promise<InvitationDetail> {
    return requestFetch<InvitationDetail>('/api/auth/organization/get-invitation', { query: { id: invitationId } })
  }

  /** Accepts an invitation addressed to the signed-in user; the organization becomes active. */
  async function accept(invitationId: string) {
    const result = await client.organization.acceptInvitation({ invitationId })
    if (!result.error) await Promise.all([refresh(), fetchSession()])
    return result
  }

  /** Declines an invitation addressed to the signed-in user. */
  function decline(invitationId: string) {
    return client.organization.rejectInvitation({ invitationId })
  }

  return {
    organizations,
    activeOrganizationId,
    activeOrganization,
    refresh,
    setActive,
    create,
    getFull,
    invite,
    cancelInvitation,
    updateMemberRole,
    removeMember,
    leave,
    remove,
    getInvitation,
    accept,
    decline,
  }
}
