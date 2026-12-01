import type { SetupStatusResponse } from '../../../shared/setup'
import { computeSetupState } from '../../lib/setup'

/** First-run status: is there an admin yet, and may the browser wizard create one? */
export default defineEventHandler(async (): Promise<SetupStatusResponse> => {
  const { knit } = useKnitConfig()
  return { state: await computeSetupState(useDB(), knitToggle(knit.allowSetup)) }
})
