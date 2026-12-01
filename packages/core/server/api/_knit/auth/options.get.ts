import type { SignInOptions } from '../../../../shared/sign-in'
import { signInOptionsFrom } from '../../../lib/sign-in'

/** The sign-in methods this site offers (providers, OpenID Connect, two-factor mode, passkeys), for the sign-in pages. Public; no secrets. */
export default defineEventHandler((): SignInOptions => signInOptionsFrom(useKnitConfig()))
