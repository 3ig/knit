/**
 * `@knit-framework/core/models`: the model layer (the model service, validation, model options,
 * signals). Framework-agnostic: used by Nitro (auto-imported) and the CLI.
 * Only drizzle-orm / drizzle-zod (and the plain logger) are imported here, so layer schema files can import it too.
 */
export {
  constraintToValidationError,
  ModelError,
  DoesNotExistError,
  MultipleObjectsReturnedError,
  PermissionDeniedError,
  ValidationError,
  type FieldIssue,
  type ValidationErrorInput,
} from './errors'
export { defineModelMeta, getModelMeta, setModelDatabase } from './registry'
export { buildScopeWhere, buildWhere, useModel, type ModelService, type UseModelOptions } from './service'
export { ModelSignal, signals } from './signals'
export { allRules, checkPolicyRule, filterViewRule, isRowOwner, policyApplies, policyContext, type ModelActor, type ModelPolicy, type PolicyContext, type PolicyRule } from './policy'
export { ambientTransaction, atomic, inAtomicBlock, onCommit, type CommitCallback } from './transaction'
export { columnKeyForName, columnsOf, modelNameOf, primaryKeyOf, sortByDependencies, tablesOf, type PrimaryKey } from './table'
export type {
  CleanContext,
  DeleteArgs,
  FieldKey,
  FieldValidator,
  FindOptions,
  MaybePromise,
  ModelDatabase,
  ModelMeta,
  NewRow,
  OrderInput,
  Page,
  PaginateOptions,
  PostSaveArgs,
  PreSaveArgs,
  PrimaryKeyValue,
  ResolvedModelMeta,
  Row,
  SignalArgsMap,
  SignalHandler,
  SignalName,
  WhereInput,
  WriteOptions,
} from './types'
export { modelSchemas, parseWrite, zodIssues } from './validation'
