import { useMemo, type CSSProperties } from 'react'
import type { CostMetric } from '../../engine/query/costProjection'
import type { ScaleResult } from '../../workers/compareProtocol'
import styles from './BreakIt.module.css'
import { BreakItChart } from './BreakItChart'
import { BreakItReadout } from './BreakItReadout'
import type { ChartInput } from './chartModel'
import { rowsToSlider, sliderToRows, SLIDER_MAX_ROWS, SLIDER_MIN_ROWS } from './chartScale'
import type { CompareQuery } from './compareStore'
import { queryName, seriesStyle } from './series'

type BreakItProps = {
  ran: CompareQuery[]
  scale: ScaleResult | null
  status: 'idle' | 'running' | 'done' | 'error'
  rows: number
  onRowsChange: (rows: number) => void
  metric: CostMetric
  onMetricChange: (metric: CostMetric) => void
}

export const METRIC_OPTIONS = [
  { value: 'work', label: 'Work', hint: 'rows examined + comparisons' },
  { value: 'rowsExamined', label: 'Rows examined', hint: '' },
  { value: 'comparisons', label: 'Comparisons', hint: '' },
  { value: 'steps', label: 'Steps', hint: '' },
] as const satisfies readonly { value: CostMetric; label: string; hint: string }[]

/** Slider resolution: fine enough that every row count on the readout is reachable smoothly. */
const SLIDER_STEPS = 1000

/** Drag the data size up to ten million rows and watch the slow query's cost curve climb. */
export function BreakIt({
  ran,
  scale,
  status,
  rows,
  onRowsChange,
  metric,
  onMetricChange,
}: BreakItProps) {
  const inputs = useMemo(
    () =>
      ran.flatMap((query, index): ChartInput[] => {
        const series = scale?.series[index]
        return series && series.points.length > 0 ? [{ slot: query.slot, series }] : []
      }),
    [ran, scale],
  )
  const metricLabel = METRIC_OPTIONS.find((option) => option.value === metric)?.label ?? 'Work'

  return (
    <section className={styles.panel} aria-label="Break it">
      <header className={styles.header}>
        <h2 className={styles.heading}>Break it: grow the data</h2>
        <p className={styles.note}>
          Every table grows with the biggest one, keeping the Data tab's proportions. Up to a few
          thousand rows each point is a real run; past the last real run the line is projected from
          how fast the cost was growing.
        </p>
      </header>

      <div className={styles.controls}>
        <label className={styles.slider}>
          <span className={styles.sliderLabel}>
            Biggest table: <strong>{rows.toLocaleString('en-US')} rows</strong>
          </span>
          <input
            type="range"
            min={0}
            max={SLIDER_STEPS}
            step={1}
            value={Math.round(rowsToSlider(rows) * SLIDER_STEPS)}
            style={{ '--fill': `${rowsToSlider(rows) * 100}%` } as CSSProperties}
            onChange={(event) =>
              onRowsChange(sliderToRows(Number(event.target.value) / SLIDER_STEPS))
            }
            aria-valuetext={`${rows.toLocaleString('en-US')} rows`}
          />
          <span className={styles.range} aria-hidden="true">
            <span>{SLIDER_MIN_ROWS.toLocaleString('en-US')}</span>
            <span>{SLIDER_MAX_ROWS.toLocaleString('en-US')}</span>
          </span>
        </label>

        <fieldset className={styles.metrics}>
          <legend className={styles.sliderLabel}>Show</legend>
          {METRIC_OPTIONS.map((option) => (
            <label key={option.value} className={styles.metric} title={option.hint || undefined}>
              <input
                type="radio"
                name="break-it-metric"
                value={option.value}
                checked={metric === option.value}
                onChange={() => onMetricChange(option.value)}
              />
              {option.label}
            </label>
          ))}
        </fieldset>
      </div>

      {status === 'running' && <p className={styles.note}>Measuring how each query grows…</p>}
      {status === 'error' && <p className={styles.note}>Measuring failed, so there is no chart.</p>}
      {inputs.length > 0 && (
        <>
          <ul className={styles.legend} aria-label="Legend">
            {inputs.map(({ slot }) => (
              <li key={slot} style={seriesStyle(slot)}>
                <span className={styles.swatch} aria-hidden="true" />
                {queryName(slot)}
              </li>
            ))}
            <li className={styles.key}>
              <span className={styles.solid} aria-hidden="true" /> measured
            </li>
            <li className={styles.key}>
              <span className={styles.dashed} aria-hidden="true" /> projected
            </li>
          </ul>
          <BreakItChart
            inputs={inputs}
            metric={metric}
            metricLabel={metricLabel}
            rows={rows}
            onPickRows={onRowsChange}
          />
          <BreakItReadout inputs={inputs} metric={metric} metricLabel={metricLabel} rows={rows} />
        </>
      )}
    </section>
  )
}
