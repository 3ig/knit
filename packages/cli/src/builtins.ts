/** Built-in `knit` commands, loaded lazily. */
import type { ArgsDef, CommandDef } from 'citty'

/** A lazily imported command module (each command has its own args type). */
export type CommandLoader = () => Promise<{ default: CommandDef<ArgsDef> }>

const COMMANDS: Record<string, () => Promise<{ default: unknown }>> = {
  startapp: () => import('./commands/startapp'),
  generate: () => import('./commands/generate'),
  makemigrations: () => import('./commands/makemigrations'),
  migrate: () => import('./commands/migrate'),
  showmigrations: () => import('./commands/showmigrations'),
  sqlmigrate: () => import('./commands/sqlmigrate'),
  removemigration: () => import('./commands/removemigration'),
  createsuperuser: () => import('./commands/createsuperuser'),
  changepassword: () => import('./commands/changepassword'),
  createtoken: () => import('./commands/createtoken'),
  sendtestemail: () => import('./commands/sendtestemail'),
  shell: () => import('./commands/shell'),
  dbshell: () => import('./commands/dbshell'),
  dumpdata: () => import('./commands/dumpdata'),
  loaddata: () => import('./commands/loaddata'),
  flush: () => import('./commands/flush'),
  seed: () => import('./commands/seed'),
  inspectdb: () => import('./commands/inspectdb'),
  check: () => import('./commands/check'),
  upgrade: () => import('./commands/upgrade'),
  doctor: () => import('./commands/doctor'),
  describe: () => import('./commands/describe'),
  routes: () => import('./commands/routes'),
  openapi: () => import('./commands/openapi'),
  mcp: () => import('./commands/mcp'),
  test: () => import('./commands/test'),
  worker: () => import('./commands/worker'),
  runtask: () => import('./commands/runtask'),
  clearcache: () => import('./commands/clearcache'),
}

/** Built-in command loaders, typed for citty (args differ per command, hence the cast). */
export const BUILTIN_COMMANDS = COMMANDS as Record<string, CommandLoader>
