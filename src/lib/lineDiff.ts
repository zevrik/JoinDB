/** Above this many line pairs, fall back to a cheap prefix/suffix comparison. */
const MAX_LCS_CELLS = 1_000_000

/**
 * Returns the 1-based numbers of lines in `next` that are new or changed compared with `previous`,
 * using a longest-common-subsequence match so inserted lines do not mark everything below them.
 */
export function changedLines(previous: string, next: string): number[] {
  if (previous === next) return []
  const a = previous === '' ? [] : previous.split('\n')
  const b = next === '' ? [] : next.split('\n')
  if (b.length === 0) return []
  if (a.length * b.length > MAX_LCS_CELLS) return prefixSuffixDiff(a, b)

  // lengths[i][j] = LCS length of a[i..] and b[j..], stored flat in one array.
  const width = b.length + 1
  const lengths = new Uint32Array((a.length + 1) * width)
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      lengths[i * width + j] =
        a[i] === b[j]
          ? (lengths[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(lengths[(i + 1) * width + j] ?? 0, lengths[i * width + j + 1] ?? 0)
    }
  }

  const changed: number[] = []
  let i = 0
  let j = 0
  while (j < b.length) {
    if (i < a.length && a[i] === b[j]) {
      i += 1
      j += 1
    } else if (
      i < a.length &&
      (lengths[(i + 1) * width + j] ?? 0) >= (lengths[i * width + j + 1] ?? 0)
    ) {
      i += 1
    } else {
      changed.push(j + 1)
      j += 1
    }
  }
  return changed
}

function prefixSuffixDiff(a: readonly string[], b: readonly string[]): number[] {
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1
  let endA = a.length - 1
  let endB = b.length - 1
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA -= 1
    endB -= 1
  }
  const changed: number[] = []
  for (let line = start; line <= endB; line += 1) changed.push(line + 1)
  return changed
}
