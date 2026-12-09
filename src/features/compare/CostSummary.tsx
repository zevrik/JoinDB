import type { QueryOutcome } from '../../workers/compareProtocol'
import { sameRows, timesMore, type CompareRow } from './compareMath'
import styles from './CostBars.module.css'
import { queryName } from './series'

type CostSummaryProps = {
  rows: CompareRow[]
  outcomes: QueryOutcome[]
  largestTable: number
}

const formatCount = (count: number) => count.toLocaleString('en-US')

function listNames(names: string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`
}

/** Which query did the least work, how much more the worst did, and whether they agree. */
export function CostSummary({ rows, outcomes, largestTable }: CostSummaryProps) {
  const costed = rows.flatMap((row) => (row.sample ? [{ ...row, work: row.sample.work }] : []))
  const best = Math.min(...costed.map((row) => row.work))
  const worst = costed.reduce<(typeof costed)[number] | null>(
    (most, row) => (row.work > (most?.work ?? -1) ? row : most),
    null,
  )
  const ratio = worst ? timesMore(worst.work, best) : null
  const names = rows.filter((row) => row.winner).map((row) => queryName(row.query.slot))
  const projected = rows.filter((row) => row.projected).map((row) => queryName(row.query.slot))
  const same = sameRows(outcomes)
  const firstRun = outcomes.find((outcome) => outcome.ok)

  return (
    <header className={styles.header}>
      <h2 className={styles.heading}>
        On the current data ({formatCount(largestTable)} rows in the biggest table)
      </h2>
      {names.length > 0 && (
        <p className={styles.summary}>
          <span className={styles.badge}>★ Least work</span>{' '}
          {names.length === 1
            ? `${names[0]} examines the fewest rows plus comparisons.`
            : `${listNames(names)} tie for the least work.`}
          {worst && ratio && ` ${queryName(worst.query.slot)} does ${ratio} as much.`}
        </p>
      )}
      {projected.length > 0 && (
        <p className={styles.note}>
          {listNames(projected)} {projected.length === 1 ? 'was' : 'were'} too big to run on this
          data, so {projected.length === 1 ? 'its' : 'their'} counts (marked ≈) are projected from
          runs on smaller tables.
        </p>
      )}
      {same === true && firstRun?.ok && (
        <p className={styles.note}>
          All of them return the same {formatCount(firstRun.rowCount)} rows.
        </p>
      )}
      {same === false && (
        <p className={styles.warning}>
          ⚠ These queries return different rows, so they do not answer the same question.
        </p>
      )}
      {rows.map(({ query, outcome, sample }) =>
        outcome.ok || sample ? null : (
          <p key={query.slot} className={styles.error} role="alert">
            {queryName(query.slot)} failed: {outcome.line ? `line ${outcome.line}: ` : ''}
            {outcome.message}
          </p>
        ),
      )}
    </header>
  )
}
