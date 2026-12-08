import { Handle, Position } from '@xyflow/react'
import type { Column } from '../../engine/schema/types'
import styles from './ColumnRow.module.css'
import { columnSourceHandle, columnTargetHandle } from './foreignKeyEdges'

type ColumnRowProps = {
  column: Column
  expanded: boolean
  isLast: boolean
  onToggle: () => void
  onAddColumn: () => void
}

function badges(column: Column): string[] {
  const list: string[] = []
  if (column.primaryKey) list.push('PK')
  if (column.references) list.push('FK')
  if (column.unique) list.push('UQ')
  if (column.notNull) list.push('NN')
  return list
}

export function ColumnRow({ column, expanded, isLast, onToggle, onAddColumn }: ColumnRowProps) {
  return (
    <div className={`${styles.row} ${isLast ? styles.last : ''}`}>
      <Handle
        type="target"
        position={Position.Left}
        id={columnTargetHandle(column.id)}
        isConnectable={false}
        className={styles.handle}
      />

      <button
        type="button"
        className={`nodrag ${styles.summary}`}
        aria-expanded={expanded}
        onClick={onToggle}
      >
        <span className={styles.name}>{column.name || '(unnamed)'}</span>
        <span className={styles.type}>{column.dataType}</span>
        <span className={styles.badges}>
          {badges(column).map((badge) => (
            <span key={badge} className={styles.badge} data-kind={badge}>
              {badge}
            </span>
          ))}
        </span>
      </button>

      {column.references && (
        <Handle
          type="source"
          position={Position.Right}
          id={columnSourceHandle(column.id)}
          isConnectable={false}
          className={styles.handle}
        />
      )}

      {isLast && (
        <button
          type="button"
          className={`nodrag ${styles.add}`}
          aria-label="Add column"
          title="Add column"
          onClick={onAddColumn}
        >
          +
        </button>
      )}
    </div>
  )
}
