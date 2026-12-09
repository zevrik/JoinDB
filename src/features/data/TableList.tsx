import { motion } from 'motion/react'
import { resolveRowCount } from '../../engine/data/defaults'
import type { TableSummary } from '../../engine/data/summarizeDataset'
import { sameIdentifier } from '../../engine/schema/identifiers'
import type { Table } from '../../engine/schema/types'
import { RowCountField } from './RowCountField'
import { formatCount } from './rowScale'
import styles from './TableList.module.css'

type TableListProps = {
  /** In fill order: parents before children. */
  tables: readonly Table[]
  rowCounts: Record<string, number>
  summaries: readonly TableSummary[] | undefined
  selectedId: string
  onSelect: (tableId: string) => void
  onRowCountChange: (tableId: string, count: number) => void
}

/** Tables in the order they fill, each with its row count. */
export function TableList(props: TableListProps) {
  const { tables, rowCounts, summaries, selectedId, onSelect, onRowCountChange } = props

  return (
    <nav className={styles.list} aria-label="Tables to fill">
      <p className={styles.hint}>
        Parents fill first, so every foreign key has a real row to point at.
      </p>
      <ol className={styles.items}>
        {tables.map((table, index) => {
          const parents = parentNames(table)
          const summary = summaries?.find((candidate) => candidate.tableId === table.id)
          const short = summary && summary.rowCount < summary.requestedRowCount
          return (
            <motion.li
              key={table.id}
              layout
              className={styles.item}
              data-selected={table.id === selectedId || undefined}
            >
              <button
                type="button"
                className={styles.select}
                aria-current={table.id === selectedId ? 'true' : undefined}
                onClick={() => onSelect(table.id)}
              >
                <span className={styles.step}>{index + 1}</span>
                <span className={styles.name}>{table.name}</span>
                {parents.length > 0 && (
                  <span className={styles.after}>after {parents.join(', ')}</span>
                )}
              </button>
              <RowCountField
                tableName={table.name}
                value={resolveRowCount(rowCounts, table.id)}
                onChange={(count) => onRowCountChange(table.id, count)}
              />
              {short && <p className={styles.short}>Made {formatCount(summary.rowCount)} rows</p>}
            </motion.li>
          )
        })}
      </ol>
    </nav>
  )
}

function parentNames(table: Table): string[] {
  const names: string[] = []
  for (const column of table.columns) {
    const parent = column.references?.table
    if (!parent || sameIdentifier(parent, table.name)) continue
    if (!names.some((name) => sameIdentifier(name, parent))) names.push(parent)
  }
  return names
}
