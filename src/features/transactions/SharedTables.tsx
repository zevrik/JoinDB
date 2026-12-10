import { AnimatePresence, motion } from 'motion/react'
import type { HeldLock, TxRow, TxSnapshot, TxTable } from '../../engine/tx/types'
import { formatValue } from './describe'
import { Padlock } from './Padlock'
import styles from './SharedTables.module.css'

/** What an open transaction is doing to the row, for a tag beside it. */
function pendingChange(row: TxRow, locks: readonly HeldLock[]) {
  if (row.insertedBy) return { session: row.insertedBy, label: 'new' }
  if (row.deletedBy) return { session: row.deletedBy, label: 'deleted' }
  const writer = locks.find((lock) => lock.mode === 'X')
  return writer ? { session: writer.session, label: 'changed' } : null
}

function TableCard({ table, snapshot }: { table: TxTable; snapshot: TxSnapshot }) {
  const locksOn = (rowId: number | null) =>
    snapshot.locks.filter((lock) => lock.target.table === table.name && lock.target.rowId === rowId)
  const waitedRows = new Set(
    snapshot.waits
      .filter((wait) => wait.to === null && wait.target.table === table.name)
      .map((wait) => wait.target.rowId),
  )

  return (
    <section className={styles.card} aria-label={`Table ${table.name}`}>
      <header className={styles.header}>
        <h3 className={styles.name}>{table.name}</h3>
        <span className={styles.meta}>
          {table.rows.length} {table.rows.length === 1 ? 'row' : 'rows'}
        </span>
        <span className={styles.locks} data-waited={waitedRows.has(null) || undefined}>
          <AnimatePresence initial={false}>
            {locksOn(null).map((lock) => (
              <Padlock
                key={`${lock.session}${lock.mode}`}
                session={lock.session}
                mode={lock.mode}
                on={`the whole ${table.name} table`}
              />
            ))}
          </AnimatePresence>
        </span>
      </header>
      <div className={styles.scroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              {table.columns.map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
              <th scope="col" className={styles.lockColumn}>
                Locks
              </th>
            </tr>
          </thead>
          <tbody>
            <AnimatePresence initial={false}>
              {table.rows.map((row) => {
                const locks = locksOn(row.id)
                const change = pendingChange(row, locks)
                return (
                  <motion.tr
                    key={row.id}
                    layout
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.25 }}
                    className={styles.row}
                    data-pending={change?.session}
                    data-deleted={row.deletedBy ? true : undefined}
                    data-waited={waitedRows.has(row.id) || undefined}
                  >
                    {row.values.map((value, index) => (
                      <td key={table.columns[index] ?? index}>
                        {value === null ? (
                          <span className={styles.null}>NULL</span>
                        ) : (
                          formatValue(value)
                        )}
                      </td>
                    ))}
                    <td className={styles.lockCell}>
                      <span className={styles.locks}>
                        {change && (
                          <span className={styles.change} data-session={change.session}>
                            {change.label} by {change.session}
                          </span>
                        )}
                        <AnimatePresence initial={false}>
                          {locks.map((lock) => (
                            <Padlock
                              key={`${lock.session}${lock.mode}`}
                              session={lock.session}
                              mode={lock.mode}
                              on={`row ${row.id} of ${table.name}`}
                            />
                          ))}
                        </AnimatePresence>
                      </span>
                    </td>
                  </motion.tr>
                )
              })}
            </AnimatePresence>
          </tbody>
        </table>
        {table.rows.length === 0 && <p className={styles.empty}>No rows.</p>}
      </div>
    </section>
  )
}

/** The tables both sessions share, with every held lock as a padlock on its row or table. */
export function SharedTables({ snapshot }: { snapshot: TxSnapshot }) {
  return (
    <div className={styles.tables}>
      {snapshot.tables.map((table) => (
        <TableCard key={table.name} table={table} snapshot={snapshot} />
      ))}
    </div>
  )
}
