import { defineEndpoint } from '../../../../../../server/lib/endpoints'
import { useModel } from '../../../../../../server/lib/models'
import { project } from '../../database/schema'

/** The projects `useModel(project).as(actor)` returns for the request's actor. */
export default defineEndpoint({
  permission: 'authenticated',
  handler: async ({ actor, organization, db }) => ({
    organization,
    names: (await useModel(project, { db }).as(actor).find({ orderBy: ['name'] })).map(row => row.name),
  }),
})
