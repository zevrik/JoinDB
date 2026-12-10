export const ROUTES = {
  /** The home page for visitors; signed-in users go on to their projects. */
  home: '/',
  signIn: '/sign-in',
  /** The dashboard: every saved project. */
  projects: '/projects',
  /** The workspace with a project that has not been saved yet. */
  newProject: '/projects/new',
  /** The workspace with a saved project: the id in the URL reopens it after a refresh. */
  project: '/projects/:projectId',
  share: '/share/:id',
} as const

/** The last segment of ROUTES.newProject; Firestore ids are 20 characters, never this word. */
export const NEW_PROJECT_SEGMENT = 'new'

/** The project id in a /projects/:projectId URL, or null for /projects/new. */
export function projectIdOf(segment: string | undefined): string | null {
  return segment === undefined || segment === NEW_PROJECT_SEGMENT ? null : segment
}

/** The workspace path of a saved project, or of a new one when there is no id yet. */
export function projectPath(id: string | null): string {
  return id === null ? ROUTES.newProject : `/projects/${encodeURIComponent(id)}`
}

/**
 * The key that decides when a page transition plays. Every workspace URL shares one, so moving
 * from /projects/new to the saved project's own URL, or between projects, keeps the workspace.
 */
export function pageKey(pathname: string): string {
  return pathname.startsWith(`${ROUTES.projects}/`) ? 'workspace' : pathname
}

/** The path of a share link; the id is made of letters and digits only. */
export function sharePath(id: string): string {
  return `/share/${encodeURIComponent(id)}`
}

/**
 * Where to send the user after sign-in. Only same-origin app paths are accepted, so a crafted
 * link cannot redirect to another site (e.g. "//evil.example" or "https://...").
 */
export function safeRedirectPath(locationState: unknown): string {
  const from =
    typeof locationState === 'object' && locationState !== null && 'from' in locationState
      ? locationState.from
      : undefined

  if (typeof from !== 'string') return ROUTES.projects
  if (!from.startsWith('/') || from.startsWith('//') || from.startsWith('/\\')) {
    return ROUTES.projects
  }
  if (from === ROUTES.signIn || from === ROUTES.home) return ROUTES.projects
  return from
}
