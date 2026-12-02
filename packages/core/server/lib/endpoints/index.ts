/**
 * `@knit-framework/core/endpoints`: custom API routes with a permission, validated input and an
 * entry in the OpenAPI document.
 */
export {
  /**
   * zod, re-exported so endpoint schemas use the same zod as Knit (which turns them into JSON
   * Schema for the OpenAPI document). Apps don't need their own zod dependency.
   * @example
   * ```ts
   * import { defineEndpoint, z } from '@knit-framework/core/endpoints'
   * ```
   */
  z,
} from 'zod'
export {
  checkEndpointRule,
  defineEndpoint,
  endpointOf,
  EndpointPermissionError,
  EndpointRequestError,
  runEndpoint,
  setEndpointRunner,
  type EndpointRequest,
  type EndpointRunner,
} from './define'
export { clearEndpoints, getEndpoints, registerEndpointModules, type EndpointModule } from './registry'
export { defaultEndpointTag, describeEndpointRule, endpointPaths, openApiMethod, openApiPath } from './openapi'
export type {
  EndpointAuthContext,
  EndpointContext,
  EndpointDefinition,
  EndpointHandler,
  EndpointObjectSchema,
  EndpointOptions,
  EndpointRoute,
  EndpointRule,
  SchemaOutput,
} from './types'
