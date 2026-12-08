export type TextChange = { from: number; to: number; insert: string }

/** Replaces only the part that differs, so the cursor and scroll position survive outside edits. */
export function minimalChange(current: string, next: string): TextChange {
  let from = 0
  while (from < current.length && from < next.length && current[from] === next[from]) from += 1
  let endCurrent = current.length
  let endNext = next.length
  while (endCurrent > from && endNext > from && current[endCurrent - 1] === next[endNext - 1]) {
    endCurrent -= 1
    endNext -= 1
  }
  return { from, to: endCurrent, insert: next.slice(from, endNext) }
}
