import type { OptimizeResult } from '../../workers/optimizeProtocol'
import { isVerifiedFaster, rankSuggestions } from './optimizeMath'
import { SuggestionCard } from './SuggestionCard'
import styles from './Suggestions.module.css'

type SuggestionsProps = {
  result: OptimizeResult
  runId: number
  onUse: (sql: string) => void
}

const formatCount = (count: number) => count.toLocaleString('en-US')

/** Every rewrite found for the query, verified faster ones first. */
export function Suggestions({ result, runId, onUse }: SuggestionsProps) {
  const ranked = rankSuggestions(result.suggestions)
  const faster = ranked.filter(isVerifiedFaster).length

  return (
    <section className={styles.list} aria-label="Rewrites">
      <header className={styles.header}>
        <h2 className={styles.heading}>
          {ranked.length === 0
            ? 'No rewrites for this query'
            : `${ranked.length} rewrite${ranked.length === 1 ? '' : 's'}, ${faster} verified faster`}
        </h2>
        <p className={styles.note}>
          Checked on {formatCount(result.largestTable)} rows in the largest table in{' '}
          {formatCount(Math.round(result.durationMs))} ms.
        </p>
      </header>
      {ranked.length === 0 && (
        <p className={styles.note}>
          None of the rules apply: the query already lists its columns, filters in the join, and
          leaves indexed columns bare. Try one of the example slow queries.
        </p>
      )}
      {ranked.map((suggestion, index) => (
        <SuggestionCard
          key={`${runId}-${suggestion.rule}-${index}`}
          suggestion={suggestion}
          original={result.formatted}
          maxWork={result.maxWork}
          runId={runId}
          onUse={onUse}
        />
      ))}
    </section>
  )
}
