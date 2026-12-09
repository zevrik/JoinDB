import { motion } from 'motion/react'
import type { Cost } from '../../engine/query/types'
import type { BaselineRun } from '../../workers/queryProtocol'
import styles from './BeforeAfter.module.css'

type BeforeAfterProps = {
  /** The same query run with no indexes. */
  before: BaselineRun
  after: Cost
}

const METRICS = [
  { key: 'rowsExamined', label: 'Rows examined' },
  { key: 'comparisons', label: 'Comparisons' },
] as const

const formatCount = (count: number) => count.toLocaleString('en-US')

function change(before: number, after: number): string {
  if (before === 0) return after === 0 ? 'no change' : 'new work'
  const percent = Math.round(((after - before) / before) * 100)
  if (percent === 0) return 'no change'
  return percent < 0 ? `▼ ${-percent}% less` : `▲ ${percent}% more`
}

/** The work the query does with its indexes, next to the same query without any. */
export function BeforeAfter({ before, after }: BeforeAfterProps) {
  if (!before.ok) {
    return (
      <section className={styles.panel} aria-label="Before and after indexes">
        <h3 className={styles.title}>Without indexes</h3>
        <p className={styles.note}>{before.message}</p>
      </section>
    )
  }

  return (
    <section className={styles.panel} aria-label="Before and after indexes">
      {METRICS.map(({ key, label }) => {
        const without = before.cost[key]
        const withIndexes = after[key]
        const scale = Math.max(without, withIndexes, 1)
        const bars = [
          { name: 'No indexes', value: without, series: 'before' },
          { name: 'With indexes', value: withIndexes, series: 'after' },
        ] as const
        return (
          <div key={key} className={styles.metric}>
            <div className={styles.metricHeader}>
              <h3 className={styles.title}>{label}</h3>
              <span className={styles.change}>{change(without, withIndexes)}</span>
            </div>
            {bars.map((bar) => (
              <div key={bar.series} className={styles.row}>
                <span className={styles.rowLabel}>{bar.name}</span>
                <div className={styles.track}>
                  <motion.div
                    className={styles.bar}
                    data-series={bar.series}
                    initial={false}
                    animate={{ width: `${(bar.value / scale) * 100}%` }}
                    transition={{ duration: 0.35, ease: 'easeOut' }}
                  />
                </div>
                <span className={styles.value}>{formatCount(bar.value)}</span>
              </div>
            ))}
          </div>
        )
      })}
    </section>
  )
}
