import { AnimatePresence, motion } from 'motion/react'
import { projectRows, type TableRows } from '../../engine/normalize/dataChecks'
import type { Analysis, DecompositionStep } from '../../engine/normalize/types'
import styles from './RelationStage.module.css'

type RelationStageProps = {
  analyses: readonly Analysis[]
  /** The split that made the tables shown, to mark what moved. */
  latest: DecompositionStep | null
  sample: TableRows | null
  rowCount: number | null
}

function RelationCard({
  analysis,
  sample,
  moved,
  isNew,
}: {
  analysis: Analysis
  sample: TableRows | null
  moved: ReadonlySet<string>
  isNew: boolean
}) {
  const { relation } = analysis
  const keyColumns = new Set(analysis.keys[0] ?? [])
  const rows = sample ? projectRows(sample, relation.attributes).rows : []
  return (
    <motion.section
      layout
      className={styles.card}
      data-new={isNew || undefined}
      aria-label={`Table ${relation.name}`}
      initial={{ opacity: 0, x: -32, scale: 0.94 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.94 }}
      transition={{ duration: 0.35, ease: 'easeOut' }}
    >
      <header className={styles.header}>
        <h3 className={styles.name}>{relation.name}</h3>
        <span className={styles.form} data-form={analysis.form}>
          {analysis.form}
        </span>
      </header>
      <div className={styles.scroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              {relation.attributes.map((column) => (
                <th
                  key={column}
                  scope="col"
                  data-key={keyColumns.has(column) || undefined}
                  data-moved={moved.has(column) || undefined}
                  aria-label={keyColumns.has(column) ? `${column} (key)` : undefined}
                >
                  {keyColumns.has(column) && (
                    <svg viewBox="0 0 16 16" className={styles.keyMark} aria-hidden="true">
                      <circle
                        cx="5"
                        cy="8"
                        r="3"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                      />
                      <path d="M8 8h6M12 8v2.5M14 8v2" stroke="currentColor" strokeWidth="1.6" />
                    </svg>
                  )}
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                {row.map((value, column) => (
                  <td key={relation.attributes[column] ?? column}>
                    {value === null ? <span className={styles.null}>NULL</span> : String(value)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </motion.section>
  )
}

/**
 * The tables as they stand after the splits shown. A split table shrinks in place while the new
 * table slides out beside it, so the before and after can be seen moving apart.
 */
export function RelationStage({ analyses, latest, sample, rowCount }: RelationStageProps) {
  const moved = new Set(
    latest?.created.attributes.filter((name) => !latest.because.fd.lhs.includes(name)) ?? [],
  )
  return (
    <div className={styles.stage}>
      {sample && rowCount !== null && rowCount > sample.rows.length && (
        <p className={styles.hint}>
          Showing the distinct values among the first {sample.rows.length} of {rowCount} rows.
        </p>
      )}
      <div className={styles.cards}>
        <AnimatePresence initial={false} mode="popLayout">
          {analyses.map((analysis) => {
            const isNew = analysis.relation.name === latest?.created.name
            return (
              <RelationCard
                key={analysis.relation.name}
                analysis={analysis}
                sample={sample}
                moved={isNew ? moved : new Set()}
                isNew={isNew}
              />
            )
          })}
        </AnimatePresence>
      </div>
    </div>
  )
}
