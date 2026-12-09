import type { Cost } from '../../engine/query/types'
import type { CheckedSuggestion, Measured } from '../../workers/optimizeProtocol'

/** One number for how hard a query worked: rows read plus comparisons, as in Compare. */
export function workOf(cost: Cost): number {
  return cost.rowsExamined + cost.comparisons
}

/**
 * A verified faster rewrite: the same rows as the original, for less work. An original too big
 * to finish loses to a rewrite that finishes.
 */
export function isVerifiedFaster(suggestion: CheckedSuggestion): boolean {
  const { verdict, original, rewrite } = suggestion
  if (verdict !== 'same' || !rewrite) return false
  return !original || workOf(rewrite.cost) < workOf(original.cost)
}

/** "12× less work", "35% less work", or null when the rewrite is not cheaper or not measured. */
export function savings(original: Measured | null, rewrite: Measured | null): string | null {
  if (!rewrite) return null
  if (!original) return 'finishes where the original did not'
  const before = workOf(original.cost)
  const after = workOf(rewrite.cost)
  if (after >= before) return null
  if (after > 0 && before / after >= 2) return `${formatTimes(before / after)}× less work`
  return `${Math.round((1 - after / before) * 100)}% less work`
}

function formatTimes(ratio: number): string {
  return ratio >= 10 ? Math.round(ratio).toLocaleString('en-US') : ratio.toFixed(1)
}

/** Verified faster rewrites first, then the rest, each group in rule order. */
export function rankSuggestions(suggestions: readonly CheckedSuggestion[]): CheckedSuggestion[] {
  return [
    ...suggestions.filter(isVerifiedFaster),
    ...suggestions.filter((suggestion) => !isVerifiedFaster(suggestion)),
  ]
}
