export type XYPosition = { x: number; y: number }

const COLUMN_WIDTH = 300
const ROW_HEIGHT = 260
const COLUMNS = 3
const ORIGIN: XYPosition = { x: 40, y: 40 }

/**
 * Picks a spot for a new card: the first free cell of a 3-wide grid, so pasted schemas land in a
 * readable layout and never stack on top of existing cards.
 */
export function nextFreePosition(taken: readonly XYPosition[]): XYPosition {
  for (let index = 0; ; index += 1) {
    const candidate = {
      x: ORIGIN.x + (index % COLUMNS) * COLUMN_WIDTH,
      y: ORIGIN.y + Math.floor(index / COLUMNS) * ROW_HEIGHT,
    }
    const overlaps = taken.some(
      (p) =>
        Math.abs(p.x - candidate.x) < COLUMN_WIDTH * 0.8 &&
        Math.abs(p.y - candidate.y) < ROW_HEIGHT * 0.8,
    )
    if (!overlaps) return candidate
  }
}
