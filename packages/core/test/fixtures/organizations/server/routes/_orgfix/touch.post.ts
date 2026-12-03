import { defineEndpoint } from '../../../../../../server/lib/endpoints'

/** A state-changing endpoint outside `/api/` (a file under `server/routes/`): who called it. */
export default defineEndpoint({
  permission: 'authenticated',
  handler: ({ user }) => ({ touchedBy: user?.email ?? null }),
})
