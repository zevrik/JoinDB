import { motion, useReducedMotion } from 'motion/react'
import type { Measured } from '../../workers/optimizeProtocol'
import styles from './CostCompare.module.css'
import { workOf } from './optimizeMath'

type CostCompareProps = {
  original: Measured | null
  rewrite: Measured | null
  /** The work limit on the full data, shown for a version that went past it. */
  maxWork: number
  /** A new run grows the bars from zero again. */
  runId: number
}

const formatCount = (count: number) => count.toLocaleString('en-US')

/** The step difference: what each version cost on the user's data, as two bars on one scale. */
export function CostCompare({ original, rewrite, maxWork, runId }: CostCompareProps) {
  const reduceMotion = useReducedMotion()
  const rows = [
    { key: 'original', label: 'Original', measured: original },
    { key: 'rewrite', label: 'Rewrite', measured: rewrite },
  ] as const
  const top = Math.max(
    1,
    ...rows.map((row) => (row.measured ? workOf(row.measured.cost) : maxWork)),
  )

  return (
    <dl className={styles.bars} aria-label="Work on your data">
      {rows.map((row, index) => {
        const work = row.measured ? workOf(row.measured.cost) : null
        return (
          <div key={row.key} className={styles.row} data-version={row.key}>
            <dt className={styles.label}>{row.label}</dt>
            <dd className={styles.track}>
              <motion.span
                key={runId}
                className={styles.bar}
                data-over={work === null || undefined}
                initial={reduceMotion ? false : { width: 0 }}
                animate={{ width: `${((work ?? top) / top) * 100}%` }}
                transition={{ duration: 0.35, ease: 'easeOut', delay: index * 0.05 }}
              />
            </dd>
            <dd className={styles.value}>
              {work === null ? (
                `more than ${formatCount(maxWork)}`
              ) : (
                <>
                  {formatCount(work)}
                  <span className={styles.detail}>
                    {formatCount(row.measured?.cost.rowsExamined ?? 0)} rows read,{' '}
                    {formatCount(row.measured?.cost.comparisons ?? 0)} comparisons
                  </span>
                </>
              )}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}
