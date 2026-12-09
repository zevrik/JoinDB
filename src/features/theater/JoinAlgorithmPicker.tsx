import { useId } from 'react'
import type { JoinAlgorithm } from '../../engine/query/types'
import styles from './JoinAlgorithmPicker.module.css'

const OPTIONS: { value: JoinAlgorithm; label: string; hint: string }[] = [
  {
    value: 'nested',
    label: 'Nested loop',
    hint: 'Reads the joined table again for every outer row. Uses indexes for lookups.',
  },
  {
    value: 'hash',
    label: 'Hash join',
    hint: 'Reads the joined table once into a hash table, then looks each outer row up.',
  },
  {
    value: 'merge',
    label: 'Merge join',
    hint: 'Sorts both sides on the join key, then walks them together.',
  },
]

type JoinAlgorithmPickerProps = {
  value: JoinAlgorithm
  onChange: (algorithm: JoinAlgorithm) => void
}

/** Run the same query with another join algorithm and compare the animation and the counts. */
export function JoinAlgorithmPicker({ value, onChange }: JoinAlgorithmPickerProps) {
  const name = useId()
  const selected = OPTIONS.find((option) => option.value === value)
  return (
    <fieldset className={styles.picker}>
      <legend className={styles.label}>Join algorithm</legend>
      <div className={styles.segments}>
        {OPTIONS.map((option) => (
          <label key={option.value} className={styles.segment} title={option.hint}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      {selected && <p className={styles.hint}>{selected.hint}</p>}
    </fieldset>
  )
}
