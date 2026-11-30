import type { AdminModelMeta } from '../../../../shared/admin'

export default defineEventHandler((event): AdminModelMeta => resolveAdminModel(event).info.meta)
