import { manyToMany, registerAdminModel, registerDashboardCard } from '../../../server/lib/admin'
import { board, boardProject, project } from './server/database/schema'

registerAdminModel(project, {
  slug: 'projects',
  label: 'Project',
  listDisplay: ['name', 'organizationId', 'ownerId'],
  searchFields: ['name'],
})

// Boards have no policy; the projects they link to do.
registerAdminModel(board, {
  slug: 'boards',
  label: 'Board',
  manyToMany: [manyToMany(boardProject, { sourceField: 'boardId', targetField: 'projectId', target: project, label: 'Projects' })],
})

// Dashboard cards whose components throw (app/admin/OrgfixBroken*.vue), next to one that works.
registerDashboardCard({ name: 'orgfix-broken-render', component: 'OrgfixBrokenRender', title: 'Broken while rendering' })
registerDashboardCard({ name: 'orgfix-broken-setup', component: 'OrgfixBrokenSetup' })
registerDashboardCard({ name: 'orgfix-fine', component: 'OrgfixFine' })
