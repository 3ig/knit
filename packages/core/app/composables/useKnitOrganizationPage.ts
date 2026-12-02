import type { OrganizationRole } from '../../shared/organizations'

/**
 * For the organization pages: a 404 unless organizations are on, labels for roles, and toasts.
 * @internal
 */
export async function useKnitOrganizationPage() {
  const { t } = useI18n()
  const toast = useToast()
  const { data: options } = await useSignInOptions()
  if (!options.value.organizations) {
    throw createError({ statusCode: 404, statusMessage: t('knit.accounts.pageNotFound'), fatal: true })
  }
  return {
    /** A role's label (`owner` → "Owner"); several comma-separated roles are joined. */
    roleLabel: (role: string): string => role.split(',').map(r => r.trim()).filter(Boolean).map(r => (['owner', 'admin', 'member'].includes(r) ? t(`knit.accounts.organizations.roles.${r}`) : r)).join(', '),
    roleItems: (roles: readonly OrganizationRole[]) => roles.map(value => ({ value, label: t(`knit.accounts.organizations.roles.${value}`) })),
    done: (title: string): void => {
      toast.add({ title, color: 'success', icon: 'i-lucide-check' })
    },
    fail: (message: string | undefined, fallback: string): void => {
      toast.add({ title: message || fallback, color: 'error', icon: 'i-lucide-circle-alert' })
    },
  }
}
