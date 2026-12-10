/** How the canvas frames its tables: a little air around them, never zoomed past 100%. */
export const FIT_VIEW_OPTIONS = { padding: 0.15, maxZoom: 1 } as const

/** Length of the smooth move when the view refits (kept under the ~400 ms UI budget). */
export const FIT_DURATION_MS = 350

/**
 * Whether a change to the table list should reframe the canvas. Tables arriving in bulk (loading
 * the example, pasting SQL, opening a project) need a refit or they land off screen; adding one
 * table by hand or removing tables keeps the user's current view.
 */
export function shouldRefit(previousIds: readonly string[], nextIds: readonly string[]): boolean {
  if (nextIds.length === 0) return false
  if (previousIds.length === 0) return true
  const previous = new Set(previousIds)
  const added = nextIds.filter((id) => !previous.has(id)).length
  const kept = nextIds.length - added
  return added > 1 || (added > 0 && kept === 0)
}
