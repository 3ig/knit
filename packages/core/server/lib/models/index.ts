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
export { buildScopeWhere, buildWhere, useModel, type ModelService, type SearchOptions, type SearchResult, type UseModelOptions } from './service'
export { decodeCursor, encodeCursor, InvalidCursorError, keysetOrderBy, keysetPage, keysetTerms, keysetWhere, type KeysetPage, type KeysetTerm } from './keyset'
export { notDeletedWhere, softDeleteColumnOf, type DeletedMode } from './soft-delete'
export { configureHistory, HISTORY_META_KEY, historyChanges, historyFieldKeys, pruneHistory, purgeHistory, readHistory, readHistoryWhere, REDACTED } from './history'
export { searchIndex, searchVector, searchVectorInfo, softDeleteColumn, type SearchVectorInfo, type SearchVectorOptions, type SearchWeight } from './columns'
export { modelOptionProblems, type ModelOptionProblem } from './checks'
export { modelRequestContext, setModelRequestContext, type ModelRequestContext } from './context'
export { ModelSignal, signals } from './signals'
export { allRules, checkPolicyRule, filterViewRule, hasOrganizationRole, inActiveOrganization, isRowOwner, policyApplies, policyContext, type ActorOrganization, type ModelActor, type ModelPolicy, type PolicyContext, type PolicyRule } from './policy'
export { ambientTransaction, atomic, inAtomicBlock, onCommit, type CommitCallback } from './transaction'
export { columnKeyForName, columnsOf, modelNameOf, primaryKeyOf, sortByDependencies, tablesOf, type PrimaryKey } from './table'
export type {
  CleanContext,
  CursorPage,
  CursorPaginateOptions,
  DeleteArgs,
  FieldKey,
  FieldValidator,
  FindOptions,
  HistoryAction,
  HistoryEntry,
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
