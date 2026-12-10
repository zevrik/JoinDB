import { Button } from '../../components/Button'
import { MAX_SEED, type DataConfig } from '../../engine/data/types'
import type { Schema, Table } from '../../engine/schema/types'
import styles from './DataToolbar.module.css'
import { ExportButtons } from './ExportButtons'
import { NumberField } from './fields'
import { formatCount } from './rowScale'
import type { DataJobState } from './useDataJob'

type DataToolbarProps = {
  seed: number
  onSeedChange: (seed: number) => void
  onNewSeed: () => void
  job: DataJobState
  schema: Schema
  config: DataConfig
  /** The table on screen, offered as CSV. */
  table: Table
}

export function DataToolbar({
  seed,
  onSeedChange,
  onNewSeed,
  job,
  schema,
  config,
  table,
}: DataToolbarProps) {
  return (
    <div className={styles.toolbar}>
      <div className={styles.seed}>
        <NumberField
          label="Seed"
          value={seed}
          min={0}
          max={MAX_SEED}
          step={1}
          onCommit={onSeedChange}
        />
        <Button variant="secondary" onClick={onNewSeed}>
          New seed
        </Button>
      </div>
      <DataStatus job={job} />
      <ExportButtons schema={schema} config={config} name="joindb-data" table={table} />
    </div>
  )
}

function DataStatus({ job }: { job: DataJobState }) {
  const { result } = job
  const issues = result
    ? [...result.issues].sort(
        (a, b) => Number(b.severity === 'error') - Number(a.severity === 'error'),
      )
    : []

  return (
    <div className={styles.status} role="status" aria-live="polite">
      {job.status === 'running' && <p className={styles.running}>Generating…</p>}
      {job.status === 'error' && (
        <p className={styles.error}>Could not generate data: {job.error}</p>
      )}
      {result && job.status !== 'running' && (
        <p className={styles.summary}>
          {formatCount(result.summary.totalRows)} rows in{' '}
          {formatCount(Math.round(result.durationMs))} ms
          {result.valid ? (
            <span className={styles.valid}>
              Valid: every key is unique and every foreign key points to a real row.
            </span>
          ) : (
            <span className={styles.invalid}>Some constraints are broken.</span>
          )}
        </p>
      )}
      {issues.length > 0 && (
        <ul className={styles.issues}>
          {issues.map((issue, index) => (
            <li key={`${issue.message}-${index}`} data-severity={issue.severity}>
              {issue.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
