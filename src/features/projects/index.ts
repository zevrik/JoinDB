import { lazy } from 'react'

// Public entry point of the projects feature. Other features import from here, not from internals.
export { ProjectMenu } from './ProjectMenu'
export { ShareButton } from './ShareButton'

/** The share page loads on its own: a visitor with a link needs none of the workspace. */
export const SharePage = lazy(() =>
  import('./SharePage').then((module) => ({ default: module.SharePage })),
)
