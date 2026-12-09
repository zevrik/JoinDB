import type { CostMetric } from '../../engine/query/costProjection'
import styles from './BreakIt.module.css'
import { ENGINE_LIMIT, type ChartInput } from './chartModel'
import { formatCompact } from './chartScale'
import { cheapest, costAt, timesMore } from './compareMath'
import { queryName, seriesStyle } from './series'

type BreakItReadoutProps = {
  inputs: ChartInput[]
  metric: CostMetric
  metricLabel: string
  rows: number
}

function comparison(
  value: number | null,
  isBest: boolean,
  bestValue: number,
  stopped: string | null,
): string {
  if (value === null) return stopped ?? 'Not measured'
  if (isBest) return '★ cheapest'
  return timesMore(value, bestValue) ?? 'about the same'
}

/** The numbers behind the chart at the slider's size: a table view of every line. */
export function BreakItReadout({ inputs, metric, metricLabel, rows }: BreakItReadoutProps) {
  const entries = inputs.map((input) => ({
    ...input,
    cost: costAt(input.series, metric, rows),
    work: costAt(input.series, 'work', rows)?.value ?? null,
  }))
  const best = new Set(cheapest(entries.map((entry) => entry.cost?.value ?? null)))
  const bestValue = Math.min(...entries.flatMap((entry) => (entry.cost ? [entry.cost.value] : [])))

  return (
    <table className={styles.readout}>
      <caption className={styles.caption}>
        {metricLabel} with {rows.toLocaleString('en-US')} rows in the biggest table
      </caption>
      <thead>
        <tr>
          <th scope="col">Query</th>
          <th scope="col">{metricLabel}</th>
          <th scope="col">Compared with the cheapest</th>
          <th scope="col">Engine</th>
        </tr>
      </thead>
      <tbody>
        {entries.map(({ slot, series, cost, work }, index) => (
          <tr key={slot} style={seriesStyle(slot)} data-slot={slot}>
            <th scope="row">
              <span className={styles.swatch} aria-hidden="true" />
              {queryName(slot)}
            </th>
            <td className={styles.number}>
              {cost ? formatCompact(cost.value) : '–'}
              {cost && (
                <span className={styles.source}>{cost.projected ? ' projected' : ' measured'}</span>
              )}
            </td>
            <td>{comparison(cost?.value ?? null, best.has(index), bestValue, series.stopped)}</td>
            <td>
              {work !== null && work > ENGINE_LIMIT ? (
                <span className={styles.refused}>
                  ⚠ Over the {formatCompact(ENGINE_LIMIT)} limit
                </span>
              ) : (
                'Would run'
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
