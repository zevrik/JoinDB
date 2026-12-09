import { useMemo, useState, type MouseEvent } from 'react'
import type { CostMetric } from '../../engine/query/costProjection'
import styles from './BreakItChart.module.css'
import { buildChartModel, CHART, ENGINE_LIMIT, X_DOMAIN, type ChartInput } from './chartModel'
import { formatCompact, SLIDER_MAX_ROWS, SLIDER_MIN_ROWS } from './chartScale'
import { costAt } from './compareMath'
import { queryName, seriesStyle } from './series'

type BreakItChartProps = {
  inputs: ChartInput[]
  metric: CostMetric
  metricLabel: string
  /** The slider's size, marked on the chart. */
  rows: number
  onPickRows: (rows: number) => void
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Each query's cost against data size on log-log axes: real runs solid, projection dashed. */
export function BreakItChart({ inputs, metric, metricLabel, rows, onPickRows }: BreakItChartProps) {
  const model = useMemo(() => buildChartModel(inputs, metric), [inputs, metric])
  const [hover, setHover] = useState<number | null>(null)
  const { x, y } = model
  const plotBottom = CHART.height - CHART.bottom
  const plotRight = CHART.width - CHART.right
  const shown = hover ?? rows

  const rowsAt = (event: MouseEvent<SVGRectElement>) => {
    const box = event.currentTarget.ownerSVGElement?.getBoundingClientRect()
    if (!box || box.width === 0) return null
    const px = ((event.clientX - box.left) / box.width) * CHART.width
    return clamp(Math.round(x.invert(px)), X_DOMAIN[0], X_DOMAIN[1])
  }

  const tooltip = inputs.map(({ slot, series }) => ({ slot, cost: costAt(series, metric, shown) }))

  return (
    <div className={styles.chart}>
      <svg
        viewBox={`0 0 ${CHART.width} ${CHART.height}`}
        className={styles.svg}
        role="img"
        aria-label={`${metricLabel} against the biggest table's row count, on log scales`}
      >
        {model.yTicks.map((tick) => (
          <g key={`y${tick}`}>
            <line
              className={styles.grid}
              x1={CHART.left}
              x2={plotRight}
              y1={y.map(tick)}
              y2={y.map(tick)}
            />
            <text
              className={styles.tick}
              x={CHART.left - 6}
              y={y.map(tick)}
              textAnchor="end"
              dominantBaseline="middle"
            >
              {formatCompact(tick)}
            </text>
          </g>
        ))}
        {model.xTicks.map((tick) => (
          <text
            key={`x${tick}`}
            className={styles.tick}
            x={x.map(tick)}
            y={plotBottom + 18}
            textAnchor="middle"
          >
            {formatCompact(tick)}
          </text>
        ))}
        <line
          className={styles.axis}
          x1={CHART.left}
          x2={plotRight}
          y1={plotBottom}
          y2={plotBottom}
        />

        {model.limitY !== null && (
          <g>
            <rect
              className={styles.limitBand}
              x={CHART.left}
              y={CHART.top}
              width={plotRight - CHART.left}
              height={Math.max(0, model.limitY - CHART.top)}
            />
            <line
              className={styles.limit}
              x1={CHART.left}
              x2={plotRight}
              y1={model.limitY}
              y2={model.limitY}
            />
            <text className={styles.limitLabel} x={CHART.left + 6} y={model.limitY - 6}>
              Engine refuses runs above {formatCompact(ENGINE_LIMIT)}
            </text>
          </g>
        )}

        {model.lines.map((line) => (
          <g key={line.slot} style={seriesStyle(line.slot)}>
            <path className={styles.measured} d={line.measured} />
            {line.projected && <path className={styles.projected} d={line.projected} />}
          </g>
        ))}

        <line
          className={styles.marker}
          x1={x.map(shown)}
          x2={x.map(shown)}
          y1={CHART.top}
          y2={plotBottom}
          data-hover={hover !== null}
        />
        {tooltip.map(({ slot, cost }) =>
          cost ? (
            <circle
              key={slot}
              className={styles.dot}
              style={seriesStyle(slot)}
              cx={x.map(shown)}
              cy={y.map(Math.max(cost.value, model.yDomain[0]))}
              r={4.5}
            />
          ) : null,
        )}

        <rect
          className={styles.hit}
          x={CHART.left}
          y={CHART.top}
          width={plotRight - CHART.left}
          height={plotBottom - CHART.top}
          onPointerMove={(event) => setHover(rowsAt(event))}
          onPointerLeave={() => setHover(null)}
          onClick={(event) => {
            const picked = rowsAt(event)
            if (picked !== null) onPickRows(clamp(picked, SLIDER_MIN_ROWS, SLIDER_MAX_ROWS))
          }}
        />
      </svg>

      {hover !== null && (
        <div
          className={styles.tooltip}
          style={{ left: `${clamp((x.map(hover) / CHART.width) * 100, 15, 85)}%` }}
          role="status"
        >
          <strong>{formatCompact(hover)} rows</strong>
          {tooltip.map(({ slot, cost }) =>
            cost ? (
              <span key={slot} className={styles.tooltipRow} style={seriesStyle(slot)}>
                <span className={styles.swatch} aria-hidden="true" />
                {queryName(slot)} {formatCompact(cost.value)}
                {cost.projected ? ' (projected)' : ''}
              </span>
            ) : null,
          )}
        </div>
      )}
    </div>
  )
}
