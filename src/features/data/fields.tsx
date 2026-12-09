import { useId, useState, type ReactNode } from 'react'
import type { Skew } from '../../engine/data/types'
import styles from './fields.module.css'

type FieldProps = { label: string; children: (id: string) => ReactNode }

function Field({ label, children }: FieldProps) {
  const id = useId()
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      {children(id)}
    </div>
  )
}

/**
 * Keeps what the user typed while it is not a valid value yet ("-", "1.", ""), and only commits
 * real values. Picks up outside changes when they differ from the draft.
 */
function useDraft<T>(
  value: T,
  format: (value: T) => string,
  same: (draft: string, value: T) => boolean,
) {
  const [draft, setDraft] = useState(() => format(value))
  const [shown, setShown] = useState(value)
  if (shown !== value) {
    setShown(value)
    if (!same(draft, value)) setDraft(format(value))
  }
  return [draft, setDraft] as const
}

type NumberFieldProps = {
  label: string
  value: number
  onCommit: (value: number) => void
  min?: number
  max?: number
  step?: number
}

export function NumberField({ label, value, onCommit, min, max, step }: NumberFieldProps) {
  const [draft, setDraft] = useDraft(value, String, (text, current) => Number(text) === current)
  return (
    <Field label={label}>
      {(id) => (
        <input
          id={id}
          className={styles.input}
          type="number"
          inputMode="decimal"
          value={draft}
          min={min}
          max={max}
          step={step}
          onChange={(event) => {
            const text = event.target.value
            setDraft(text)
            const parsed = Number(text)
            if (text.trim() !== '' && Number.isFinite(parsed)) onCommit(parsed)
          }}
        />
      )}
    </Field>
  )
}

type TextListFieldProps = { label: string; values: string[]; onCommit: (values: string[]) => void }

const splitList = (text: string) => text.split(',').map((part) => part.trim())

/** A comma-separated list. Empty entries are kept while typing and ignored by the generator. */
export function TextListField({ label, values, onCommit }: TextListFieldProps) {
  const [draft, setDraft] = useDraft(
    values,
    (list) => list.join(', '),
    (text, list) => splitList(text).join('\u0001') === list.join('\u0001'),
  )
  return (
    <Field label={label}>
      {(id) => (
        <input
          id={id}
          className={styles.input}
          value={draft}
          spellCheck={false}
          onChange={(event) => {
            setDraft(event.target.value)
            onCommit(splitList(event.target.value))
          }}
        />
      )}
    </Field>
  )
}

type DateFieldProps = { label: string; value: string; onCommit: (value: string) => void }

export function DateField({ label, value, onCommit }: DateFieldProps) {
  return (
    <Field label={label}>
      {(id) => (
        <input
          id={id}
          className={styles.input}
          type="date"
          value={value}
          onChange={(event) => onCommit(event.target.value)}
        />
      )}
    </Field>
  )
}

type SkewToggleProps = { value: Skew; onChange: (skew: Skew) => void }

const SKEW_OPTIONS: { value: Skew; label: string; hint: string }[] = [
  { value: 'even', label: 'Even', hint: 'Every value is about as likely' },
  { value: 'realistic', label: 'Realistic', hint: 'A few values are popular, most are rare' },
]

export function SkewToggle({ value, onChange }: SkewToggleProps) {
  const name = useId()
  return (
    <fieldset className={styles.skew}>
      <legend className={styles.label}>Distribution</legend>
      <div className={styles.segments}>
        {SKEW_OPTIONS.map((option) => (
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
    </fieldset>
  )
}
