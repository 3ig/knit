/**
 * First-run setup state, shared by the setup endpoints and the /admin/setup page.
 * - `ready`: an admin exists; use /admin/login.
 * - `needs-admin`: no admin yet and the wizard is allowed (dev by default).
 * - `needs-migrations`: auth tables are missing; run `pnpm manage migrate` (or enable auto-migrate).
 * - `disabled`: no admin yet but the wizard is off (production); use `pnpm manage createsuperuser`.
 */
export type SetupState = 'ready' | 'needs-admin' | 'needs-migrations' | 'disabled'

export interface SetupStatusResponse {
  state: SetupState
}

export const SETUP_MIN_PASSWORD = 8
