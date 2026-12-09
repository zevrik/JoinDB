import { useMemo } from 'react'
import { Button } from '../../components/Button'
import { resolveRowCount } from '../../engine/data/defaults'
import { dataStore, useDataConfig } from '../data'
import { indexStore } from '../index-lab'
import { useSchemaStore } from '../schema'
import { suggestQuery } from './exampleQueries'
import { JoinAlgorithmPicker } from './JoinAlgorithmPicker'
import { QueryPanel, WATCHABLE_ROW_COUNT } from './QueryPanel'
import styles from './QueryTheater.module.css'
import { runTheaterQuery } from './runQuery'
import { TheaterIndexes } from './TheaterIndexes'
import { TheaterPlayer } from './TheaterPlayer'
import { useTheaterStore } from './theaterStore'

type QueryTheaterProps = {
  /** Switches to the Schema tab, offered when there are no tables to query. */
  onOpenSchema?: () => void
}

/**
 * Run a query on the generated rows and watch the engine execute it step by step (Phase 3), add
 * indexes and watch the plan change (Phase 4), and switch the join algorithm (Phase 6).
 */
export function QueryTheater({ onOpenSchema }: QueryTheaterProps) {
  const schema = useSchemaStore((s) => s.schema)
  const config = useDataConfig()
  const storedSql = useTheaterStore((s) => s.sql)
  const setSql = useTheaterStore((s) => s.setSql)
  const status = useTheaterStore((s) => s.status)
  const result = useTheaterStore((s) => s.result)
  const error = useTheaterStore((s) => s.error)
  const errorId = useTheaterStore((s) => s.errorId)
  const runId = useTheaterStore((s) => s.runId)
  const autoplay = useTheaterStore((s) => s.autoplay)
  const ranSql = useTheaterStore((s) => s.ranSql)
  const joinAlgorithm = useTheaterStore((s) => s.joinAlgorithm)
  const setJoinAlgorithm = useTheaterStore((s) => s.setJoinAlgorithm)

  const sql = storedSql ?? suggestQuery(schema)
  const largestTable = useMemo(
    () => Math.max(0, ...schema.tables.map((table) => resolveRowCount(config.rowCounts, table.id))),
    [schema, config.rowCounts],
  )

  const run = (query: string, play: boolean) =>
    void runTheaterQuery(schema, config, query, indexStore.getState().indexes, play)

  if (schema.tables.length === 0) {
    return (
      <div className={styles.empty}>
        <h1 className={styles.emptyTitle}>No tables to query</h1>
        <p className={styles.emptyText}>
          Build a schema first: add tables or paste <code>CREATE TABLE</code> statements.
        </p>
        {onOpenSchema && <Button onClick={onOpenSchema}>Open Schema</Button>}
      </div>
    )
  }

  return (
    <div className={styles.theater}>
      <div className={styles.side}>
        <QueryPanel
          sql={sql}
          onSqlChange={setSql}
          onRun={() => run(sql, true)}
          running={status === 'running'}
          error={error}
          errorKey={errorId}
          largestTable={largestTable}
          onUseSmallTables={() =>
            dataStore.getState().setRowCounts(
              schema.tables.map((table) => table.id),
              WATCHABLE_ROW_COUNT,
            )
          }
        />
        <JoinAlgorithmPicker
          value={joinAlgorithm}
          onChange={(algorithm) => {
            setJoinAlgorithm(algorithm)
            // Play the same query again, to watch the new algorithm from its first step.
            if (ranSql !== null) run(ranSql, true)
          }}
        />
        <TheaterIndexes
          schema={schema}
          result={result}
          onChange={() => {
            if (ranSql !== null) run(ranSql, false)
          }}
        />
      </div>
      <div className={styles.main}>
        {result ? (
          <TheaterPlayer result={result} runId={runId} autoplay={autoplay} />
        ) : (
          <div className={styles.placeholder}>
            <p>
              Run the query to watch it execute: each table is read row by row, rows that fail a
              test fade out, and matches slide into the result.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
