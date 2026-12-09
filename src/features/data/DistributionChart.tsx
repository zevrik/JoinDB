import { motion } from 'motion/react'
import { useState } from 'react'
import type { Bar, Distribution } from '../../engine/data/summarizeDataset'
import styles from './DistributionChart.module.css'
import { formatCount } from './rowScale'

type DistributionChartProps = {
  columnName: string
  distribution: Distribution
  /** Rows with a value, for shares in the tooltip. */
  total: number
  /** Changes on every regeneration, so the bars grow again. */
  version: number
}

const share = (count: number, total: number) =>
  total > 0 ? `${Math.round((count / total) * 100)}%` : '0%'

/** A one-series column chart of a column's values: the shape of the generated data at a glance. */
export function DistributionChart({
  columnName,
  distribution,
  total,
  version,
}: DistributionChartProps) {
  if (distribution.kind === 'empty') return <p className={styles.note}>No values</p>
  if (distribution.kind === 'unique') {
    return <p className={styles.note}>Every value is different</p>
  }

  const bars =
    distribution.kind === 'top' && distribution.other > 0
      ? [...distribution.bars, { label: 'Other values', count: distribution.other }]
      : distribution.bars

  const top = distribution.kind === 'top' ? distribution.bars[0] : undefined
  const caption =
    distribution.kind === 'histogram'
      ? { start: distribution.min, end: distribution.max }
      : { start: top ? `Top: ${top.label}` : '', end: top ? share(top.count, total) : '' }

  return (
    <figure className={styles.chart} aria-label={`Distribution of ${columnName}`}>
      <Columns bars={bars} total={total} version={version} />
      <figcaption className={styles.axis} aria-hidden="true">
        <span className={styles.start}>{caption.start}</span>
        <span>{caption.end}</span>
      </figcaption>
      <table className={styles.srOnly}>
        <caption>Distribution of {columnName}</caption>
        <thead>
          <tr>
            <th scope="col">{distribution.kind === 'histogram' ? 'Range' : 'Value'}</th>
            <th scope="col">Rows</th>
          </tr>
        </thead>
        <tbody>
          {bars.map((bar) => (
            <tr key={bar.label}>
              <td>{bar.label}</td>
              <td>{formatCount(bar.count)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

function Columns({ bars, total, version }: { bars: Bar[]; total: number; version: number }) {
  const [hovered, setHovered] = useState<number | null>(null)
  const highest = Math.max(1, ...bars.map((bar) => bar.count))
  const active = hovered === null ? undefined : bars[hovered]

  return (
    <div className={styles.plot} onMouseLeave={() => setHovered(null)} aria-hidden="true">
      {bars.map((bar, index) => (
        // The whole slot is the hover target, not just the (possibly tiny) bar.
        <div key={bar.label} className={styles.slot} onMouseEnter={() => setHovered(index)}>
          <motion.div
            key={version}
            className={styles.bar}
            data-active={hovered === index || undefined}
            style={{ height: `${Math.max(4, (bar.count / highest) * 100)}%` }}
            initial={{ scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ duration: 0.25, delay: index * 0.015, ease: 'easeOut' }}
          />
        </div>
      ))}
      {active && hovered !== null && (
        <div
          className={styles.tooltip}
          style={{ left: `${((hovered + 0.5) / bars.length) * 100}%` }}
        >
          <span className={styles.tooltipLabel}>{active.label}</span>
          <span>
            {formatCount(active.count)} rows · {share(active.count, total)}
          </span>
        </div>
      )}
    </div>
  )
}
