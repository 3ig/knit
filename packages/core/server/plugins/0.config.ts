import { formatConfigProblems } from '../../shared/config-schema'
import { knitError } from '../../shared/errors'

/**
 * Checks every setting before anything else starts (this file sorts first): a wrong or missing
 * environment variable stops the server here, naming the variable, what it does and an example,
 * instead of failing at the first request that needs it. Warnings (variables that set nothing)
 * are logged by `0.logger.ts` once logging is configured.
 */
export default defineNitroPlugin(() => {
  const { problems } = useKnitConfigResult()
  const first = problems.find(p => p.level === 'error')
  if (!first) return
  const error = knitError(first.code, formatConfigProblems(problems))
  error.stack = error.message // the list is the whole story; a stack into Knit's bundle adds nothing
  throw error
})
