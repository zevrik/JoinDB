import { useId } from 'react'
import { NORMALIZE_DEMOS, type NormalizeDemoId } from '../../engine/normalize/demos'
import type { Schema } from '../../engine/schema/types'
import { sourceKey, type NormalizeSource } from './normalizeStore'
import styles from './SourcePicker.module.css'

type SourcePickerProps = {
  schema: Schema
  source: NormalizeSource
  onChange: (source: NormalizeSource) => void
}

/** Choose one of the project's tables, or a demo table built to need splitting. */
export function SourcePicker({ schema, source, onChange }: SourcePickerProps) {
  const id = useId()
  return (
    <label className={styles.picker} htmlFor={id}>
      <span className={styles.label}>Table</span>
      <select
        id={id}
        value={sourceKey(source)}
        onChange={(event) => {
          const [kind, value = ''] = event.target.value.split(/:(.*)/)
          onChange(
            kind === 'demo'
              ? { kind: 'demo', id: value as NormalizeDemoId }
              : { kind: 'project', tableId: value },
          )
        }}
      >
        {schema.tables.length > 0 && (
          <optgroup label="Your tables">
            {schema.tables.map((table) => (
              <option key={table.id} value={`table:${table.id}`}>
                {table.name}
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label="Demos">
          {NORMALIZE_DEMOS.map((demo) => (
            <option key={demo.id} value={`demo:${demo.id}`}>
              {demo.title}
            </option>
          ))}
        </optgroup>
      </select>
    </label>
  )
}
