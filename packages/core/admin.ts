import { registerAdminModel } from './server/lib/admin'
import { user } from './server/database/schema'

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
    role: 'Comma-separated roles. `admin` grants access to this panel.',
    banned: 'Banned users cannot sign in.',
  },
  permissions: { create: false },
})
