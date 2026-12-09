import { motion } from 'motion/react'
import type { Value } from '../../engine/data/types'
import type { Column } from '../../engine/schema/types'
import styles from './PreviewTable.module.css'
import { formatCount } from './rowScale'

type PreviewTableProps = {
  tableName: string
  columns: readonly Column[]
  /** Column ids in the order of each row's cells. */
  columnIds: readonly string[]
  rows: readonly Value[][]
  rowCount: number
  /** Changes on every regeneration, so the rows cascade in again. */
  version: number
}

/** Stagger per row: 20 rows finish inside the ~400 ms motion budget. */
const ROW_STAGGER_S = 0.015

export function PreviewTable({
  tableName,
  columns,
  columnIds,
  rows,
  rowCount,
  version,
}: PreviewTableProps) {
  const byId = new Map(columns.map((column) => [column.id, column]))

  return (
    <section className={styles.preview} aria-label={`Preview of ${tableName}`}>
      <h3 className={styles.title}>
        First {rows.length} of {formatCount(rowCount)} rows
      </h3>
      <div className={styles.scroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              {columnIds.map((id) => (
                <th key={id} scope="col">
                  {byId.get(id)?.name ?? ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody key={version}>
            {rows.map((row, index) => (
              <motion.tr
                key={index}
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: index * ROW_STAGGER_S }}
              >
                {row.map((value, cell) => (
                  <Cell key={columnIds[cell] ?? cell} value={value} />
                ))}
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function Cell({ value }: { value: Value }) {
  if (value === null) {
    return (
      <td>
        <span className={styles.null}>NULL</span>
      </td>
    )
  }
  const text = String(value)
  return (
    <td className={typeof value === 'number' ? styles.number : undefined} title={text}>
      {text}
    </td>
  )
}
