import { motion, useReducedMotion } from 'motion/react'
import { Button } from '../../components/Button'
import type { CheckedSuggestion } from '../../workers/optimizeProtocol'
import { CostCompare } from './CostCompare'
import { isVerifiedFaster, savings } from './optimizeMath'
import { RewrittenSql } from './RewrittenSql'
import styles from './SuggestionCard.module.css'

type SuggestionCardProps = {
  suggestion: CheckedSuggestion
  /** The original query, printed the same way as the rewrite. */
  original: string
  maxWork: number
  runId: number
  onUse: (sql: string) => void
}

const ALGORITHM_NAMES = { nested: 'nested loops', hash: 'hash joins', merge: 'merge joins' }
const formatCount = (count: number) => count.toLocaleString('en-US')

function verdictText({ verdict, checkedOn }: CheckedSuggestion): string {
  if (verdict === 'different') return '✗ Different rows on your data: not a safe rewrite here'
  if (verdict === 'unverified') return 'Not verified: too big to run, even on a smaller copy'
  if (checkedOn === null) return '✓ Same rows on your data'
  return `✓ Same rows on a smaller copy of your data (${formatCount(checkedOn)} rows in the largest table)`
}

/** One rewrite: why it helps, whether it returns the same rows, and what it saves. */
export function SuggestionCard({
  suggestion,
  original,
  maxWork,
  runId,
  onUse,
}: SuggestionCardProps) {
  const reduceMotion = useReducedMotion()
  const faster = isVerifiedFaster(suggestion)
  const saved = savings(suggestion.original, suggestion.rewrite)
  const { original: before, rewrite: after } = suggestion

  return (
    <motion.article
      layout={!reduceMotion}
      className={styles.card}
      data-faster={faster || undefined}
      aria-label={suggestion.title}
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
    >
      <header className={styles.header}>
        <h3 className={styles.title}>{suggestion.title}</h3>
        {faster && saved && <span className={styles.saving}>{saved}</span>}
      </header>
      <p className={styles.reason}>{suggestion.reason}</p>
      <p className={styles.verdict} data-verdict={suggestion.verdict}>
        {verdictText(suggestion)}
      </p>

      <CostCompare original={before} rewrite={after} maxWork={maxWork} runId={runId} />
      <p className={styles.note}>
        Both versions ran with {ALGORITHM_NAMES[suggestion.algorithm]}
        {before &&
          after &&
          `: ${formatCount(before.steps)} steps before, ${formatCount(after.steps)} after`}
        .
        {suggestion.keep && before && after && (
          <>
            {' '}
            The rewrite hands back {formatCount(after.values)} values instead of{' '}
            {formatCount(before.values)}.
          </>
        )}
      </p>

      <RewrittenSql original={original} sql={suggestion.sql} />
      <div className={styles.actions}>
        <Button variant="secondary" onClick={() => onUse(suggestion.sql)}>
          Use this query
        </Button>
      </div>
    </motion.article>
  )
}
