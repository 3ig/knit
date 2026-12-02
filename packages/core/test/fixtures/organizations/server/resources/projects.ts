import { defineResource } from '../../../../../server/lib/resources'
import { project } from '../database/schema'

export default defineResource(project, {
  slug: 'projects',
  fields: ['id', 'name', 'organizationId'],
  readonlyFields: ['organizationId'],
  permissions: {
    list: 'authenticated',
    retrieve: 'authenticated',
    create: 'authenticated',
    update: 'authenticated',
    delete: 'authenticated',
  },
})
