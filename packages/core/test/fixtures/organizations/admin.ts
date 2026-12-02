import { registerAdminModel } from '../../../server/lib/admin'
import { project } from './server/database/schema'

registerAdminModel(project, {
  slug: 'projects',
  label: 'Project',
  listDisplay: ['name', 'organizationId', 'ownerId'],
  searchFields: ['name'],
})
