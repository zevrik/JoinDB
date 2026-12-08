import { useUpdateNodeInternals, type Node, type NodeProps } from '@xyflow/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import type { Table } from '../../engine/schema/types'
import { ColumnEditor, type ForeignKeyOption } from './ColumnEditor'
import { ColumnRow } from './ColumnRow'
import { useSchemaStore } from './schemaStore'
import styles from './TableNode.module.css'

export type TableNodeData = { tableId: string }
export type TableFlowNode = Node<TableNodeData, 'table'>

function foreignKeyOptions(tables: readonly Table[], ownColumnId: string): ForeignKeyOption[] {
  return tables.flatMap((table) =>
    table.columns
      .filter((column) => column.id !== ownColumnId)
      .map((column) => ({
        ref: { table: table.name, column: column.name },
        label: `${table.name}.${column.name}`,
      })),
  )
}

/** A table card on the canvas. Click a column to edit it; hover the last row to add one. */
export function TableNode({ id }: NodeProps<TableFlowNode>) {
  const tables = useSchemaStore((s) => s.schema.tables)
  const table = useMemo(() => tables.find((t) => t.id === id), [tables, id])
  const renameTable = useSchemaStore((s) => s.renameTable)
  const removeTable = useSchemaStore((s) => s.removeTable)
  const addColumn = useSchemaStore((s) => s.addColumn)
  const updateColumn = useSchemaStore((s) => s.updateColumn)
  const removeColumn = useSchemaStore((s) => s.removeColumn)

  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [newColumnId, setNewColumnId] = useState<string | null>(null)

  // Handles appear and disappear with columns and foreign keys; React Flow must re-measure them.
  const updateNodeInternals = useUpdateNodeInternals()
  const handleKey = table?.columns.map((c) => `${c.id}:${c.references ? 1 : 0}`).join('|')
  useEffect(() => {
    updateNodeInternals(id)
  }, [handleKey, id, updateNodeInternals])

  if (!table) return null

  const handleAddColumn = () => {
    const columnId = addColumn(table.id)
    setExpandedId(columnId)
    setNewColumnId(columnId)
  }

  return (
    <motion.div
      className={styles.card}
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', duration: 0.35, bounce: 0.3 }}
    >
      <header className={styles.header}>
        <input
          className={`nodrag ${styles.title}`}
          value={table.name}
          aria-label="Table name"
          spellCheck={false}
          onChange={(e) => renameTable(table.id, e.target.value)}
        />
        <button
          type="button"
          className={`nodrag ${styles.remove}`}
          aria-label={`Delete table ${table.name}`}
          title="Delete table"
          onClick={() => removeTable(table.id)}
        >
          ×
        </button>
      </header>

      {table.columns.map((column, index) => (
        <div key={column.id}>
          <ColumnRow
            column={column}
            expanded={expandedId === column.id}
            isLast={index === table.columns.length - 1}
            onToggle={() => setExpandedId(expandedId === column.id ? null : column.id)}
            onAddColumn={handleAddColumn}
          />
          <AnimatePresence initial={false}>
            {expandedId === column.id && (
              <motion.div
                className={styles.expander}
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
              >
                <ColumnEditor
                  column={column}
                  foreignKeyOptions={foreignKeyOptions(tables, column.id)}
                  autoFocusName={newColumnId === column.id}
                  onChange={(patch) => updateColumn(table.id, column.id, patch)}
                  onRemove={() => removeColumn(table.id, column.id)}
                  onClose={() => setExpandedId(null)}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      ))}

      {table.columns.length === 0 && (
        <button type="button" className={`nodrag ${styles.firstColumn}`} onClick={handleAddColumn}>
          + Add a column
        </button>
      )}
    </motion.div>
  )
}
