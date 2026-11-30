/** Shared fixtures: the real core + example-blog schemas, merged like the app does. */
import * as blogSchema from '../../../../layers/example-blog/server/database/schema'
import * as coreSchema from '../../server/database/schema'

export { blogSchema, coreSchema }
export const schema = { ...coreSchema, ...blogSchema }
