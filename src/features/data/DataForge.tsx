import { useMemo } from 'react'
import { Button } from '../../components/Button'
import type { DataConfig } from '../../engine/data/types'
import { orderByDependencies } from '../../engine/schema/generateSchemaSql'
import { useSchemaStore } from '../schema'
import styles from './DataForge.module.css'
import { DataToolbar } from './DataToolbar'
import { useDataStore } from './dataStore'
import { TableDetail } from './TableDetail'
import { TableList } from './TableList'
import { useDataJob } from './useDataJob'

type DataForgeProps = {
  /** Switches to the Schema tab, offered when there is nothing to fill yet. */
  onOpenSchema?: () => void
}

/** Phase 2: seeded, foreign-key-aware test data for the current schema. */
export function DataForge({ onOpenSchema }: DataForgeProps) {
  const schema = useSchemaStore((s) => s.schema)
  const seed = useDataStore((s) => s.seed)
  const rowCounts = useDataStore((s) => s.rowCounts)
  const generators = useDataStore((s) => s.generators)
  const selectedTableId = useDataStore((s) => s.selectedTableId)
  const { setSeed, newSeed, setRowCount, setGenerator, selectTable } = useDataStore((s) => s)

  const config = useMemo<DataConfig>(
    () => ({ seed, rowCounts, generators }),
    [seed, rowCounts, generators],
  )
  const job = useDataJob(schema, config)
  const tables = useMemo(() => orderByDependencies(schema.tables), [schema])
  const selected = tables.find((table) => table.id === selectedTableId) ?? tables[0]

  if (!selected) {
    return (
      <div className={styles.empty}>
        <h1 className={styles.emptyTitle}>No tables to fill</h1>
        <p className={styles.emptyText}>
          Build a schema first: add tables or paste <code>CREATE TABLE</code> statements.
        </p>
        {onOpenSchema && <Button onClick={onOpenSchema}>Open Schema</Button>}
      </div>
    )
  }

  const summaries = job.result?.summary.tables
  return (
    <div className={styles.forge}>
      <DataToolbar seed={seed} onSeedChange={setSeed} onNewSeed={newSeed} job={job} />
      <div className={styles.body}>
        <TableList
          tables={tables}
          rowCounts={rowCounts}
          summaries={summaries}
          selectedId={selected.id}
          onSelect={selectTable}
          onRowCountChange={setRowCount}
        />
        <TableDetail
          table={selected}
          generators={generators}
          summary={summaries?.find((summary) => summary.tableId === selected.id)}
          version={job.version}
          onGeneratorChange={setGenerator}
        />
      </div>
    </div>
  )
}
