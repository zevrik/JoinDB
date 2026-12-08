export const ROUTES = {
  workspace: '/',
  signIn: '/sign-in',
} as const

/**
 * Where to send the user after sign-in. Only same-origin app paths are accepted, so a crafted
 * link cannot redirect to another site (e.g. "//evil.example" or "https://...").
 */
export function safeRedirectPath(locationState: unknown): string {
  const from =
    typeof locationState === 'object' && locationState !== null && 'from' in locationState
      ? locationState.from
      : undefined

  if (typeof from !== 'string') return ROUTES.workspace
  if (!from.startsWith('/') || from.startsWith('//') || from.startsWith('/\\')) {
    return ROUTES.workspace
  }
  if (from === ROUTES.signIn) return ROUTES.workspace
  return from
}
