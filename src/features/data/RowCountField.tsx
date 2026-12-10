import { useState, type CSSProperties } from 'react'
import { MAX_ROWS, MIN_ROWS } from '../../engine/data/types'
import styles from './RowCountField.module.css'
import { formatCount, rowsToSlider, SLIDER_STEPS, sliderToRows } from './rowScale'

type RowCountFieldProps = {
  tableName: string
  value: number
  onChange: (count: number) => void
}

/** A log-scale slider from 10 to 1,000,000 rows, plus a box for an exact number. */
export function RowCountField({ tableName, value, onChange }: RowCountFieldProps) {
  const [draft, setDraft] = useState<string | null>(null)

  const commitDraft = () => {
    if (draft === null) return
    const parsed = Number(draft.replaceAll(',', ''))
    if (draft.trim() !== '' && Number.isFinite(parsed)) onChange(parsed)
    setDraft(null)
  }

  return (
    <div className={styles.field}>
      <input
        className={styles.slider}
        type="range"
        min={0}
        max={SLIDER_STEPS}
        value={rowsToSlider(value)}
        // The filled part of the track, drawn in CSS: browsers only expose it natively in Firefox.
        style={{ '--fill': `${(rowsToSlider(value) / SLIDER_STEPS) * 100}%` } as CSSProperties}
        aria-label={`Rows in ${tableName}`}
        aria-valuetext={`${formatCount(value)} rows`}
        onChange={(event) => onChange(sliderToRows(Number(event.target.value)))}
      />
      <input
        className={styles.count}
        inputMode="numeric"
        aria-label={`Exact row count for ${tableName}`}
        title={`${formatCount(MIN_ROWS)} to ${formatCount(MAX_ROWS)} rows`}
        value={draft ?? formatCount(value)}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commitDraft}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commitDraft()
          if (event.key === 'Escape') setDraft(null)
        }}
      />
    </div>
  )
}
