import type { SourceSnapshot } from '../../workers/queryProtocol'
import type { RowTone } from './frames'
import { formatCell, formatCount } from './format'
import { rowWindow } from './stageView'
import styles from './StageTable.module.css'

type SourceTableProps = {
  snapshot: SourceSnapshot
  cursor: number | null
  tones: ReadonlyMap<number, RowTone>
  current: ReadonlySet<number>
}

/** Rows shown around the cursor; the engine may read thousands, the stage follows one. */
const WINDOW_SIZE = 10

/** One FROM table with the highlight on the row the loop is reading. */
export function SourceTable({ snapshot, cursor, tones, current }: SourceTableProps) {
  const entries = rowWindow(snapshot, cursor, WINDOW_SIZE)
  const title =
    snapshot.alias === snapshot.table ? snapshot.table : `${snapshot.table} AS ${snapshot.alias}`

  return (
    <section className={styles.card} aria-label={`Table ${title}`}>
      <header className={styles.header}>
        <h3 className={styles.title}>{title}</h3>
        <span className={styles.meta}>{formatCount(snapshot.rowCount)} rows</span>
      </header>
      <div className={styles.scroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col" className={styles.rowId}>
                #
              </th>
              {snapshot.columns.map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) =>
              entry.kind === 'gap' ? (
                <tr key={`gap-${entry.after}`} className={styles.gap} aria-hidden="true">
                  <td colSpan={snapshot.columns.length + 1}>⋯</td>
                </tr>
              ) : (
                <tr
                  key={entry.rowId}
                  className={styles.row}
                  data-tone={tones.get(entry.rowId)}
                  data-current={current.has(entry.rowId) || undefined}
                  data-cursor={entry.rowId === cursor || undefined}
                  aria-current={entry.rowId === cursor ? 'true' : undefined}
                >
                  <td className={styles.rowId}>{entry.rowId + 1}</td>
                  {entry.values.map((value, index) => (
                    <td
                      key={snapshot.columns[index] ?? index}
                      className={value === null ? styles.null : undefined}
                    >
                      {formatCell(value)}
                    </td>
                  ))}
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
