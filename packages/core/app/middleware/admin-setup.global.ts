import type { SetupStatusResponse } from '#framework/setup-types'

/**
 * First-run guard (runs before `admin.global`): until an admin exists, every /admin page
 * redirects to the setup wizard; afterwards /admin/setup redirects to the login page.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  if (!to.path.startsWith('/admin')) return

  const state = useState<SetupStatusResponse['state'] | null>('framework:setup-state', () => null)
  if (state.value !== 'ready') {
    const fetcher = import.meta.server ? useRequestFetch() : $fetch
    state.value = (await fetcher<SetupStatusResponse>('/api/_framework/setup')).state
  }

  const onSetup = to.path === '/admin/setup'
  if (state.value === 'ready' && onSetup) return navigateTo('/admin/login')
  if (state.value !== 'ready' && !onSetup) return navigateTo('/admin/setup')
})
