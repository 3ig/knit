/**
 * `@knit-framework/core/resources`: public REST resources (Django REST Framework: `ModelViewSet`,
 * permission classes, `get_queryset`, serializers) with generated OpenAPI 3.1.
 */
export { defineResource, isResource } from './define'
export { allOf, anyOf, checkRule, defaultRule, describePermissions, isOwner, ResourcePermissionError, ResourceRequestError, ruleFor, ruleIsDynamic } from './permissions'
export { clearResources, findResourceForTable, getResource, getResources, registerResource, registerResourceModules } from './registry'
export { resourceInfo, type ResourceInfo } from './introspect'
export {
  createResource,
  deleteResource,
  listResource,
  parseResourceId,
  resolveScope,
  resourceChoices,
  resourceFilterWhere,
  resourceOrderBy,
  resourceSchema,
  retrieveResource,
  serializeRows,
  updateResource,
  type ResourceQuery,
} from './service'
export { buildOpenApiDocument, describeRule, type JsonSchema, type OpenApiDocument, type OpenApiOptions } from './openapi'
export { renderResourceDocs } from './docs'
export type {
  ResourceAction,
  ResourceContext,
  ResourceDefinition,
  ResourceEvent,
  ResourceLevel,
  ResourceOptions,
  ResourcePermissions,
  ResourceRule,
  ResourceUser,
  SerializedRow,
} from './types'
