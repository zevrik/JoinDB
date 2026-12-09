import { resolveGenerator } from '../../engine/data/defaults'
import type { TableSummary } from '../../engine/data/summarizeDataset'
import type { GeneratorSpec } from '../../engine/data/types'
import type { Table } from '../../engine/schema/types'
import { ColumnGenerator } from './ColumnGenerator'
import { PreviewTable } from './PreviewTable'
import { formatCount } from './rowScale'
import styles from './TableDetail.module.css'

type TableDetailProps = {
  table: Table
  generators: Record<string, GeneratorSpec>
  summary: TableSummary | undefined
  version: number
  onGeneratorChange: (columnId: string, spec: GeneratorSpec) => void
}

/** The selected table: a generator per column, then a preview of the rows it produced. */
export function TableDetail({
  table,
  generators,
  summary,
  version,
  onGeneratorChange,
}: TableDetailProps) {
  return (
    <section className={styles.detail} aria-labelledby={`table-${table.id}`}>
      <header className={styles.header}>
        <h2 id={`table-${table.id}`} className={styles.title}>
          {table.name}
        </h2>
        {summary && <span className={styles.count}>{formatCount(summary.rowCount)} rows</span>}
      </header>

      {table.columns.length === 0 ? (
        <p className={styles.empty}>This table has no columns yet. Add some in the Schema tab.</p>
      ) : (
        <ul className={styles.columns} aria-label={`Columns of ${table.name}`}>
          {table.columns.map((column) => (
            <ColumnGenerator
              key={column.id}
              table={table}
              column={column}
              spec={resolveGenerator(table, column, generators[column.id])}
              summary={summary?.columns.find((candidate) => candidate.columnId === column.id)}
              rowCount={summary?.rowCount ?? 0}
              version={version}
              onChange={(spec) => onGeneratorChange(column.id, spec)}
            />
          ))}
        </ul>
      )}

      {summary && summary.preview.length > 0 && (
        <PreviewTable
          tableName={table.name}
          columns={table.columns}
          columnIds={summary.columnIds}
          rows={summary.preview}
          rowCount={summary.rowCount}
          version={version}
        />
      )}
    </section>
  )
}
