import { useMemo } from 'react'
import { Button } from '../../components/Button'
import { dataStore, useDataConfig } from '../data'
import { indexStore, useIndexStore } from '../index-lab'
import { useSchemaStore } from '../schema'
import { BreakIt } from './BreakIt'
import styles from './CompareLab.module.css'
import {
  compareStore,
  freeSlot,
  useCompareStore,
  withSlots,
  type CompareQuery,
} from './compareStore'
import { CostBars } from './CostBars'
import { suggestQueries } from './exampleQueries'
import { QueryTabs } from './QueryTabs'
import { runComparison } from './runCompare'

type CompareLabProps = {
  /** Switches to the Schema tab, offered when there are no tables to query. */
  onOpenSchema?: () => void
}

/** Small enough that even a three-table cross product stays under the compare work limit. */
const SMALL_ROW_COUNT = 100

const sameQueries = (a: CompareQuery[], b: CompareQuery[]) =>
  a.length === b.length &&
  a.every((query, index) => query.slot === b[index]?.slot && query.sql === b[index]?.sql)

/** Phase 5: run two to five queries on the same data, compare their costs, then grow the data. */
export function CompareLab({ onOpenSchema }: CompareLabProps) {
  const schema = useSchemaStore((s) => s.schema)
  const config = useDataConfig()
  const indexCount = useIndexStore((s) => s.indexes.length)
  const stored = useCompareStore((s) => s.queries)
  const activeSlot = useCompareStore((s) => s.activeSlot)
  const status = useCompareStore((s) => s.status)
  const ran = useCompareStore((s) => s.ran)
  const result = useCompareStore((s) => s.result)
  const scale = useCompareStore((s) => s.scale)
  const scaleStatus = useCompareStore((s) => s.scaleStatus)
  const error = useCompareStore((s) => s.error)
  const rows = useCompareStore((s) => s.rows)
  const metric = useCompareStore((s) => s.metric)
  const runId = useCompareStore((s) => s.runId)
  const { setQueries, setActiveSlot, setRows, setMetric } = compareStore.getState()

  const queries = useMemo(() => stored ?? withSlots(suggestQueries(schema)), [stored, schema])
  const flash = useMemo(() => {
    const index = ran.findIndex((query) => query.slot === activeSlot)
    const outcome = result?.outcomes[index]
    return outcome && !outcome.ok && outcome.line ? { lines: [outcome.line], key: runId } : null
  }, [ran, result, activeSlot, runId])

  const running = status === 'running'
  const canRun = !running && queries.every((query) => query.sql.trim() !== '')
  const run = () => {
    if (canRun) void runComparison(schema, config, queries, indexStore.getState().indexes)
  }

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
    <div className={styles.lab}>
      <section
        className={styles.side}
        aria-label="Queries"
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault()
            run()
          }
        }}
      >
        <QueryTabs
          queries={queries}
          activeSlot={activeSlot}
          onSelect={setActiveSlot}
          onAdd={() => {
            const slot = freeSlot(queries)
            const copy = queries.find((query) => query.slot === activeSlot) ?? queries[0]
            if (slot !== null) setQueries([...queries, { slot, sql: copy?.sql ?? '' }], slot)
          }}
          onRemove={(slot) => {
            const index = queries.findIndex((query) => query.slot === slot)
            const rest = queries.filter((query) => query.slot !== slot)
            const next = rest[Math.min(index, rest.length - 1)]?.slot ?? 1
            setQueries(rest, slot === activeSlot ? next : activeSlot)
          }}
          onSqlChange={(slot, sql) =>
            setQueries(queries.map((query) => (query.slot === slot ? { ...query, sql } : query)))
          }
          flash={flash}
        />
        <div className={styles.actions}>
          <Button onClick={run} disabled={!canRun}>
            {running ? 'Comparing…' : 'Compare queries'}
          </Button>
          <span className={styles.shortcut}>Ctrl + Enter</span>
        </div>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <p className={styles.hint}>
          Every query runs on the rows from the Data tab (same seed, same rows)
          {indexCount > 0
            ? ` with the ${indexCount} index${indexCount === 1 ? '' : 'es'} from the Queries tab`
            : ''}
          . The cheapest is the one that examines the fewest rows plus comparisons.
        </p>
        {result?.outcomes.some((outcome) => !outcome.ok && outcome.tooBig) && (
          <div className={styles.tooBig}>
            <p className={styles.hint}>
              A query needed too much work on {result.largestTable.toLocaleString('en-US')} rows.
              Compare on smaller tables, and let the Break-it chart show what happens at size.
            </p>
            <Button
              variant="secondary"
              onClick={() =>
                dataStore.getState().setRowCounts(
                  schema.tables.map((table) => table.id),
                  SMALL_ROW_COUNT,
                )
              }
            >
              Use {SMALL_ROW_COUNT} rows per table
            </Button>
          </div>
        )}
        {result && !sameQueries(queries, ran) && (
          <p className={styles.hint}>
            The queries changed since the last run. Compare again to update.
          </p>
        )}
      </section>

      <div className={styles.main}>
        {result ? (
          <>
            <CostBars ran={ran} result={result} scale={scale} runId={runId} />
            <BreakIt
              ran={ran}
              scale={scale}
              status={scaleStatus}
              rows={rows}
              onRowsChange={setRows}
              metric={metric}
              onMetricChange={setMetric}
            />
          </>
        ) : (
          <div className={styles.placeholder}>
            <p>
              Compare runs every query on the same rows and shows what each one cost. Then drag the
              Break-it slider to ten million rows and watch the slow one blow up.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
