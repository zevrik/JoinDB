import { useId } from 'react'
import { Button } from '../../components/Button'
import type { ColumnPatch } from '../../engine/schema/operations'
import type { Column, ForeignKeyRef } from '../../engine/schema/types'
import styles from './ColumnEditor.module.css'

export type ForeignKeyOption = { ref: ForeignKeyRef; label: string }

type ColumnEditorProps = {
  column: Column
  foreignKeyOptions: readonly ForeignKeyOption[]
  autoFocusName?: boolean
  onChange: (patch: ColumnPatch) => void
  onRemove: () => void
  onClose: () => void
}

const COMMON_TYPES = [
  'INTEGER',
  'BIGINT',
  'SMALLINT',
  'DECIMAL(10, 2)',
  'REAL',
  'BOOLEAN',
  'VARCHAR(255)',
  'CHAR(10)',
  'TEXT',
  'DATE',
  'TIMESTAMP',
] as const

const FLAGS = [
  { key: 'primaryKey', label: 'Primary key' },
  { key: 'unique', label: 'Unique' },
  { key: 'notNull', label: 'Not null' },
] as const

const encodeRef = (ref: ForeignKeyRef | null) =>
  ref ? JSON.stringify([ref.table, ref.column]) : ''

function decodeRef(value: string): ForeignKeyRef | null {
  if (!value) return null
  const parsed: unknown = JSON.parse(value)
  if (Array.isArray(parsed) && typeof parsed[0] === 'string' && typeof parsed[1] === 'string') {
    return { table: parsed[0], column: parsed[1] }
  }
  return null
}

/** The expanded row under a column: every property of the column, applied as you type. */
export function ColumnEditor({
  column,
  foreignKeyOptions,
  autoFocusName = false,
  onChange,
  onRemove,
  onClose,
}: ColumnEditorProps) {
  const id = useId()
  const typesListId = `${id}-types`

  return (
    <div
      className={`nodrag nowheel ${styles.editor}`}
      role="group"
      aria-label={`Edit column ${column.name}`}
    >
      <label className={styles.field}>
        <span>Name</span>
        <input
          value={column.name}
          autoFocus={autoFocusName}
          onChange={(e) => onChange({ name: e.target.value })}
        />
      </label>

      <label className={styles.field}>
        <span>Type</span>
        <input
          value={column.dataType}
          list={typesListId}
          onChange={(e) => onChange({ dataType: e.target.value.toUpperCase() })}
        />
        <datalist id={typesListId}>
          {COMMON_TYPES.map((type) => (
            <option key={type} value={type} />
          ))}
        </datalist>
      </label>

      <fieldset className={styles.flags}>
        <legend className={styles.srOnly}>Constraints</legend>
        {FLAGS.map(({ key, label }) => (
          <label key={key} className={styles.flag}>
            <input
              type="checkbox"
              checked={column[key]}
              onChange={(e) => onChange({ [key]: e.target.checked })}
            />
            {label}
          </label>
        ))}
      </fieldset>

      <label className={styles.field}>
        <span>Default</span>
        <input
          value={column.defaultValue ?? ''}
          placeholder="e.g. 0, 'active', CURRENT_TIMESTAMP"
          onChange={(e) =>
            onChange({ defaultValue: e.target.value === '' ? null : e.target.value })
          }
        />
      </label>

      <label className={styles.field}>
        <span>References</span>
        <select
          value={encodeRef(column.references)}
          onChange={(e) => onChange({ references: decodeRef(e.target.value) })}
        >
          <option value="">No foreign key</option>
          {foreignKeyOptions.map((option) => (
            <option key={encodeRef(option.ref)} value={encodeRef(option.ref)}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <div className={styles.actions}>
        <Button variant="ghost" onClick={onRemove}>
          Delete column
        </Button>
        <Button variant="secondary" onClick={onClose}>
          Done
        </Button>
      </div>
    </div>
  )
}
