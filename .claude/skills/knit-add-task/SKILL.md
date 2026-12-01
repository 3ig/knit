---
name: knit-add-task
description: Add a background or scheduled task to a Knit app - generate it, write run(), enqueue it, schedule it with cron, run it by hand and test it. Use when asked for background work, a job, a queue, a cron job, or "do X every night" in a Knit project.
---

# Add a background or scheduled task

1. **Look first.**
   - `knit_describe` with `section: "tasks"` (or `pnpm -s manage runtask --json`) lists the existing tasks and schedules.
   - Note the backend: `NUXT_KNIT_TASKS_BACKEND` is `immediate` (default, runs in-process) or `database` (queued in a table, with retries).
2. **Generate the file.** `pnpm manage generate task <app> <name>` writes `layers/<app>/server/tasks/<name>.ts` with task `<label>.<name>`. A running `pnpm dev` picks it up.
3. **Write `run(payload, ctx)`.**
   - Task files also run outside the server: no auto-imports. Import tables from `../database/schema` and use `ctx.db`.
   - Write through `useModel(table, { db: ctx.db })` from `@knit-framework/core/models` so validators and signals run.
   - Return something JSON-serialisable; throw to fail (the database backend retries up to `maxAttempts`).
   - Scheduled work: add `schedule: '0 3 * * *'` (cron). It runs once per due time, however many processes run.
4. **Enqueue it** from server code: `await enqueue('<label>.<name>', payload)` (auto-imported, checked against the task's payload type). Inside another task, use `ctx.enqueue(taskObject, payload)`.
5. **Run it by hand.** `pnpm -s manage runtask <label>.<name> --payload '{"note":"hi"}' --json` prints `{ ok, result }` or `{ ok: false, error }`. On PGlite, stop `pnpm dev` first.
6. **Test it.** Add `layers/<app>/test/tasks.test.ts` with `createTestDatabase` and `configureTasks()` before `enqueue()`, passing the task object, not its name. Copy the sample from the tasks guide, "Test a task" (it explains `KNIT_E1701`).
7. **Verify.**
   - `pnpm manage test --unit` and `pnpm typecheck` pass; `pnpm -s manage check --json` (MCP: `knit_check`) has no errors.
   - `knit_describe` with `section: "tasks"` lists the task (and its schedule).
   - With the database backend, the run appears in the queue table with status `succeeded` (the tasks guide, "Check that a task ran").

Guide: `knit_docs { "topic": "tasks" }` (or `docs/tasks.md`).
