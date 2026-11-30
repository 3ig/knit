import { registerAdminModel } from './server/lib/admin'
import { authGroup, user } from './server/database/schema'

// Users are created via sign-up or `pnpm manage createsuperuser` (BetterAuth owns password hashing),
// so the generic admin only edits and deletes them.
registerAdminModel(user, {
  slug: 'users',
  icon: 'i-lucide-users',
  group: 'Authentication',
  label: 'User',
  listDisplay: ['email', 'name', 'role', 'banned', 'emailVerified', 'createdAt'],
  searchFields: ['email', 'name'],
  ordering: ['-createdAt'],
  displayField: 'email',
  readonlyFields: ['id', 'createdAt', 'updatedAt'],
  widgets: { banReason: 'textarea' },
  help: {
    role: 'Comma-separated roles. `admin` = superuser (everything); `staff` = may enter this admin, limited by '
      + 'permissions. Assign groups and permissions at /admin/auth/users.',
    banned: 'Banned users cannot sign in.',
  },
  permissions: { create: false },
})

// Django: django.contrib.auth.admin.GroupAdmin. Permissions are assigned at /admin/auth/groups.
registerAdminModel(authGroup, {
  slug: 'groups',
  icon: 'i-lucide-users-round',
  group: 'Authentication',
  label: 'Group',
  listDisplay: ['name', 'createdAt'],
  searchFields: ['name'],
  ordering: ['name'],
  readonlyFields: ['createdAt', 'updatedAt'],
  help: { name: 'Assign this group\'s permissions and members at /admin/auth/groups.' },
})
