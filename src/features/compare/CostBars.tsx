import { motion } from 'motion/react'
import type { CompareResult, ScaleResult } from '../../workers/compareProtocol'
import { compareRows } from './compareMath'
import type { CompareQuery } from './compareStore'
import styles from './CostBars.module.css'
import { CostSummary } from './CostSummary'
import { queryName, seriesStyle } from './series'

type CostBarsProps = {
  ran: CompareQuery[]
  result: CompareResult
  /** Gives a query too big to run here a projected cost. */
  scale: ScaleResult | null
  /** A new run grows the bars from zero again. */
  runId: number
}

const METRICS = [
  { key: 'steps', label: 'Steps' },
  { key: 'rowsExamined', label: 'Rows examined' },
  { key: 'comparisons', label: 'Comparisons' },
] as const

const formatCount = (count: number) => count.toLocaleString('en-US')

/** What each query cost on the current data, side by side, with the cheapest one marked. */
export function CostBars({ ran, result, scale, runId }: CostBarsProps) {
  const rows = compareRows(ran, result.outcomes, scale?.series, result.largestTable)

  return (
    <section className={styles.panel} aria-label="Cost on the current data">
      <CostSummary rows={rows} outcomes={result.outcomes} largestTable={result.largestTable} />

      <div className={styles.metrics}>
        {METRICS.map(({ key, label }) => {
          const top = Math.max(1, ...rows.map((row) => row.sample?.[key] ?? 0))
          return (
            <div key={key} className={styles.metric} role="group" aria-label={label}>
              <h3 className={styles.title}>{label}</h3>
              {rows.map((row, index) => {
                if (!row.sample) return null
                const value = row.sample[key]
                return (
                  <div
                    key={row.query.slot}
                    className={styles.row}
                    data-winner={row.winner}
                    data-projected={row.projected}
                    style={seriesStyle(row.query.slot)}
                  >
                    <span className={styles.rowLabel}>
                      <span className={styles.swatch} aria-hidden="true" />
                      {queryName(row.query.slot)}
                    </span>
                    <div className={styles.track}>
                      <motion.div
                        key={runId}
                        className={styles.bar}
                        initial={{ width: 0 }}
                        animate={{ width: `${(value / top) * 100}%` }}
                        transition={{ duration: 0.35, ease: 'easeOut', delay: index * 0.04 }}
                      />
                    </div>
                    <span className={styles.value}>
                      {row.projected ? '≈ ' : ''}
                      {formatCount(value)}
                    </span>
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </section>
  )
}
