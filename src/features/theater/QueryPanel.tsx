import { useMemo } from 'react'
import { Button } from '../../components/Button'
import { SqlEditor } from '../../components/SqlEditor'
import { formatCount } from './format'
import styles from './QueryPanel.module.css'
import type { QueryError } from './theaterStore'

/** Small enough that a 3-table join plays from start to finish without skipping. */
export const WATCHABLE_ROW_COUNT = 20

type QueryPanelProps = {
  sql: string
  onSqlChange: (sql: string) => void
  onRun: () => void
  running: boolean
  error: QueryError | null
  /** Each error gets a new key, so the editor flashes its line again. */
  errorKey: number
  /** The most rows any table has in the Data tab. */
  largestTable: number
  onUseSmallTables: () => void
}

/** Write a SELECT, run it in the engine worker, and see what went wrong if it fails. */
export function QueryPanel({
  sql,
  onSqlChange,
  onRun,
  running,
  error,
  errorKey,
  largestTable,
  onUseSmallTables,
}: QueryPanelProps) {
  const flash = useMemo(
    () => (error?.line ? { lines: [error.line], key: errorKey } : null),
    [error, errorKey],
  )

  return (
    <section
      className={styles.panel}
      aria-label="Query"
      onKeyDown={(event) => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
          event.preventDefault()
          if (!running) onRun()
        }
      }}
    >
      <div className={styles.editor}>
        <SqlEditor label="SQL query" value={sql} onChange={onSqlChange} flash={flash} />
      </div>

      <div className={styles.actions}>
        <Button onClick={onRun} disabled={running || sql.trim() === ''}>
          {running ? 'Running…' : 'Run query'}
        </Button>
        <span className={styles.shortcut}>Ctrl + Enter</span>
      </div>

      {error && (
        <p className={styles.error} role="alert">
          {error.line ? `Line ${error.line}: ` : ''}
          {error.message}
        </p>
      )}

      <div className={styles.hint}>
        <p>
          Runs on the rows from the Data tab (same seed, same rows). The supported subset is SELECT,
          JOIN, WHERE, GROUP BY, HAVING, ORDER BY and LIMIT.
        </p>
        {largestTable > WATCHABLE_ROW_COUNT && (
          <>
            <p>
              The largest table has {formatCount(largestTable)} rows, so a join takes many steps.
              Fewer rows make a run you can watch from start to finish.
            </p>
            <Button variant="secondary" onClick={onUseSmallTables}>
              Use {WATCHABLE_ROW_COUNT} rows per table
            </Button>
          </>
        )}
      </div>
    </section>
  )
}
