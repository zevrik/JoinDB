import type { GeneratorSpec } from '../../engine/data/types'
import type { Column } from '../../engine/schema/types'
import { DateField, NumberField, SkewToggle, TextListField } from './fields'
import styles from './GeneratorFields.module.css'

type GeneratorFieldsProps = {
  column: Column
  spec: GeneratorSpec
  onChange: (spec: GeneratorSpec) => void
}

/** The settings of one generator: a range, a list, a start value, or how skewed it is. */
export function GeneratorFields({ column, spec, onChange }: GeneratorFieldsProps) {
  switch (spec.kind) {
    case 'sequence':
      return (
        <div className={styles.fields}>
          <NumberField
            label="Start at"
            value={spec.start}
            step={1}
            onCommit={(start) => onChange({ ...spec, start: Math.trunc(start) })}
          />
        </div>
      )
    case 'number':
      return (
        <div className={styles.fields}>
          <NumberField
            label="Min"
            value={spec.min}
            onCommit={(min) => onChange({ ...spec, min })}
          />
          <NumberField
            label="Max"
            value={spec.max}
            onCommit={(max) => onChange({ ...spec, max })}
          />
          <NumberField
            label="Decimals"
            value={spec.decimals}
            min={0}
            max={6}
            step={1}
            onCommit={(decimals) => onChange({ ...spec, decimals: Math.trunc(decimals) })}
          />
          <SkewToggle value={spec.skew} onChange={(skew) => onChange({ ...spec, skew })} />
        </div>
      )
    case 'date':
      return (
        <div className={styles.fields}>
          <DateField
            label="From"
            value={spec.from}
            onCommit={(from) => onChange({ ...spec, from })}
          />
          <DateField label="To" value={spec.to} onCommit={(to) => onChange({ ...spec, to })} />
        </div>
      )
    case 'pick':
      return (
        <div className={styles.fields}>
          <div className={styles.wide}>
            <TextListField
              label="Values, comma-separated"
              values={spec.values}
              onCommit={(values) => onChange({ ...spec, values })}
            />
          </div>
          <SkewToggle value={spec.skew} onChange={(skew) => onChange({ ...spec, skew })} />
        </div>
      )
    case 'foreignKey':
      return (
        <div className={styles.fields}>
          <p className={styles.note}>
            Picks real <code>{column.references?.table}</code> rows, so every value matches.
          </p>
          <SkewToggle value={spec.skew} onChange={(skew) => onChange({ ...spec, skew })} />
        </div>
      )
    default:
      return null
  }
}
