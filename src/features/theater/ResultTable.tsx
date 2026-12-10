import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef } from 'react'
import type { Value } from '../../engine/data/types'
import { formatCell, formatCount } from './format'
import styles from './StageTable.module.css'

type ResultTableProps = {
  columns: readonly string[]
  /** The result rows the worker sent: the first ones, in final order. */
  rows: readonly Value[][]
  rowCount: number
  /** How many result rows have been emitted at this point of the playback. */
  emitted: number
  /** Keeps the newest row in view while it plays. */
  follow: boolean
}

/** Rows that slide in at once; a jump to the end shows the rest without animating 200 rows. */
const ANIMATED_ROWS = 30

/** The result, filling up as the engine emits rows. */
export function ResultTable({ columns, rows, rowCount, emitted, follow }: ResultTableProps) {
  const shown = rows.slice(0, Math.min(emitted, rows.length))
  const scroll = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = scroll.current
    if (follow && element) element.scrollTop = element.scrollHeight
  }, [follow, shown.length])

  return (
    <section className={`${styles.card} ${styles.result}`} aria-label="Result">
      <header className={styles.header}>
        <h3 className={styles.title}>Result</h3>
        <span className={styles.meta} aria-live="polite">
          {formatCount(emitted)} of {formatCount(rowCount)} rows
          {emitted > rows.length && ` (first ${formatCount(rows.length)} shown)`}
        </span>
      </header>
      <div className={styles.scroll} ref={scroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              {columns.map((column, index) => (
                <th key={`${column}-${index}`} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <AnimatePresence initial={false}>
              {shown.map((row, rowIndex) => (
                <motion.tr
                  key={rowIndex}
                  className={styles.row}
                  data-tone="matched"
                  initial={
                    rowIndex >= shown.length - ANIMATED_ROWS ? { opacity: 0, x: -16 } : false
                  }
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                >
                  {row.map((value, index) => (
                    <td key={index} className={value === null ? styles.null : undefined}>
                      {formatCell(value)}
                    </td>
                  ))}
                </motion.tr>
              ))}
            </AnimatePresence>
          </tbody>
        </table>
        {shown.length === 0 && <p className={styles.empty}>No rows yet.</p>}
      </div>
    </section>
  )
}
