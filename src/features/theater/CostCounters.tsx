import type { Cost } from '../../engine/query/types'
import styles from './CostCounters.module.css'
import { formatCount } from './format'

type CostCountersProps = { cost: Cost }

const COUNTERS: { key: keyof Cost; label: string; hint: string }[] = [
  {
    key: 'rowsExamined',
    label: 'Rows examined',
    hint: 'Base-table rows read, counting every re-read of an inner table',
  },
  { key: 'comparisons', label: 'Comparisons', hint: 'Tests made by ON, WHERE, HAVING and sorting' },
  { key: 'rowsEmitted', label: 'Result rows', hint: 'Rows sent to the result so far' },
]

/** Live cost of the query so far, from the engine's own counters. */
export function CostCounters({ cost }: CostCountersProps) {
  return (
    <dl className={styles.counters}>
      {COUNTERS.map((counter) => (
        <div key={counter.key} className={styles.counter} title={counter.hint}>
          <dt>{counter.label}</dt>
          <dd>{formatCount(cost[counter.key])}</dd>
        </div>
      ))}
    </dl>
  )
}
