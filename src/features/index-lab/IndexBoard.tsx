import { AnimatePresence, motion } from 'motion/react'
import { useState, type DragEvent } from 'react'
import { sameIndex, type IndexDef } from '../../engine/index/types'
import styles from './IndexBoard.module.css'

/** The drag payload type, so drops from anything else are ignored. */
const INDEX_CHIP = 'application/x-joindb-index'

export type BoardTable = {
  id: string
  name: string
  columns: { id: string; name: string; dataType: string }[]
}

type IndexBoardProps = {
  tables: readonly BoardTable[]
  indexes: readonly IndexDef[]
  /** Indexes the current plan reads through. */
  used: readonly IndexDef[]
  onAdd: (index: IndexDef) => void
  onRemove: (index: IndexDef) => void
}

/** Drag the index chip onto a column (or press its + button) to index it. */
export function IndexBoard({ tables, indexes, used, onAdd, onRemove }: IndexBoardProps) {
  const [target, setTarget] = useState<string | null>(null)

  const accepts = (event: DragEvent) => event.dataTransfer.types.includes(INDEX_CHIP)

  return (
    <section className={styles.board} aria-label="Indexes">
      <header className={styles.header}>
        <h2 className={styles.title}>Indexes</h2>
        <span
          className={styles.chip}
          draggable
          onDragStart={(event) => {
            event.dataTransfer.setData(INDEX_CHIP, 'index')
            event.dataTransfer.effectAllowed = 'copy'
          }}
          title="Drag onto a column"
        >
          + Index
        </span>
      </header>
      <p className={styles.hint}>
        Drag the chip onto a column, or press a column’s + button. The query runs again and the
        planner decides whether the index helps.
      </p>

      {tables.length === 0 && <p className={styles.hint}>Run a query to index its tables.</p>}

      {tables.map((table) => (
        <div key={table.id} className={styles.table}>
          <h3 className={styles.tableName}>{table.name}</h3>
          <ul className={styles.columns}>
            {table.columns.map((column) => {
              const index = { tableId: table.id, columnId: column.id }
              const key = `${table.id}:${column.id}`
              const indexed = indexes.some((existing) => sameIndex(existing, index))
              const isUsed = used.some((existing) => sameIndex(existing, index))
              return (
                <li
                  key={column.id}
                  className={styles.column}
                  data-drop-target={target === key || undefined}
                  onDragOver={(event) => {
                    if (!accepts(event)) return
                    event.preventDefault()
                    event.dataTransfer.dropEffect = 'copy'
                    setTarget(key)
                  }}
                  onDragLeave={() => setTarget((current) => (current === key ? null : current))}
                  onDrop={(event) => {
                    if (!accepts(event)) return
                    event.preventDefault()
                    setTarget(null)
                    if (!indexed) onAdd(index)
                  }}
                >
                  <span className={styles.columnName}>{column.name}</span>
                  <span className={styles.type}>{column.dataType}</span>
                  <AnimatePresence initial={false} mode="popLayout">
                    {indexed ? (
                      <motion.span
                        key="chip"
                        className={styles.placed}
                        data-used={isUsed || undefined}
                        initial={{ opacity: 0, scale: 0.6 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.6 }}
                        transition={{ duration: 0.2 }}
                      >
                        {isUsed ? 'used' : 'unused'}
                        <button
                          type="button"
                          className={styles.remove}
                          onClick={() => onRemove(index)}
                          aria-label={`Remove index on ${table.name}.${column.name}`}
                        >
                          ×
                        </button>
                      </motion.span>
                    ) : (
                      <motion.button
                        key="add"
                        type="button"
                        className={styles.add}
                        onClick={() => onAdd(index)}
                        aria-label={`Add index on ${table.name}.${column.name}`}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.15 }}
                      >
                        +
                      </motion.button>
                    )}
                  </AnimatePresence>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </section>
  )
}
