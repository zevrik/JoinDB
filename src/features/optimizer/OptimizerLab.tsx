import { useMemo } from 'react'
import { Button } from '../../components/Button'
import { SqlEditor } from '../../components/SqlEditor'
import { useDataConfig } from '../data'
import { indexStore, useIndexStore } from '../index-lab'
import { useSchemaStore } from '../schema'
import { slowQueries } from './exampleQueries'
import styles from './OptimizerLab.module.css'
import { optimizerStore, useOptimizerStore } from './optimizerStore'
import { Suggestions } from './Suggestions'
import { runOptimize } from './runOptimize'

type OptimizerLabProps = {
  /** Switches to the Schema tab, offered when there are no tables to query. */
  onOpenSchema?: () => void
}

/** Phase 6: paste a slow query and get rewrites, each run next to the original on your data. */
export function OptimizerLab({ onOpenSchema }: OptimizerLabProps) {
  const schema = useSchemaStore((s) => s.schema)
  const config = useDataConfig()
  const indexCount = useIndexStore((s) => s.indexes.length)
  const stored = useOptimizerStore((s) => s.sql)
  const status = useOptimizerStore((s) => s.status)
  const ranSql = useOptimizerStore((s) => s.ranSql)
  const result = useOptimizerStore((s) => s.result)
  const error = useOptimizerStore((s) => s.error)
  const errorId = useOptimizerStore((s) => s.errorId)
  const runId = useOptimizerStore((s) => s.runId)
  const { setSql } = optimizerStore.getState()

  const examples = useMemo(() => slowQueries(schema), [schema])
  const sql = stored ?? examples[0]?.sql ?? ''
  const flash = useMemo(
    () => (error?.line ? { lines: [error.line], key: errorId } : null),
    [error, errorId],
  )
  const running = status === 'running'
  const canRun = !running && sql.trim() !== ''
  const run = () => {
    if (canRun) void runOptimize(schema, config, sql, indexStore.getState().indexes)
  }

  if (schema.tables.length === 0) {
    return (
      <div className={styles.empty}>
        <h1 className={styles.emptyTitle}>No tables to optimize</h1>
        <p className={styles.emptyText}>
          Build a schema first: add tables or paste <code>CREATE TABLE</code> statements.
        </p>
        {onOpenSchema && <Button onClick={onOpenSchema}>Open Schema</Button>}
      </div>
    )
  }

  return (
    <div className={styles.lab}>
      <section
        className={styles.side}
        aria-label="Slow query"
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault()
            run()
          }
        }}
      >
        {examples.length > 1 && (
          <div className={styles.examples} role="group" aria-label="Example slow queries">
            {examples.map((example) => (
              <button
                key={example.label}
                type="button"
                className={styles.example}
                aria-pressed={example.sql === sql}
                onClick={() => setSql(example.sql)}
              >
                {example.label}
              </button>
            ))}
          </div>
        )}
        <div className={styles.editor}>
          <SqlEditor label="Slow query" value={sql} onChange={setSql} flash={flash} />
        </div>
        <div className={styles.actions}>
          <Button onClick={run} disabled={!canRun}>
            {running ? 'Checking rewrites…' : 'Find faster rewrites'}
          </Button>
          <span className={styles.shortcut}>Ctrl + Enter</span>
        </div>
        {error && (
          <p className={styles.error} role="alert">
            {error.line ? `Line ${error.line}: ` : ''}
            {error.message}
          </p>
        )}
        <p className={styles.hint}>
          Each rewrite runs next to your query on the rows from the Data tab
          {indexCount > 0
            ? ` with the ${indexCount} index${indexCount === 1 ? '' : 'es'} from the Queries tab`
            : ''}
          . It counts as faster only when both return the same rows.
          {indexCount === 0 &&
            ' Add an index in the Queries tab to see rewrites that let a query use it.'}
        </p>
        {result && ranSql !== sql && (
          <p className={styles.hint}>The query changed since the last run. Run it again.</p>
        )}
      </section>

      <div className={styles.main}>
        {result ? (
          <Suggestions result={result} runId={runId} onUse={setSql} />
        ) : (
          <div className={styles.placeholder}>
            <p>
              Paste a slow query and JoinDB suggests rewrites: list the columns you need, unwrap an
              indexed column, turn a subquery into a join, or filter earlier. Each one is run on
              your data to prove it returns the same rows for less work.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
