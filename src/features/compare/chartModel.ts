import { projectCost, type CostMetric } from '../../engine/query/costProjection'
import { DEFAULT_MAX_WORK } from '../../engine/query/executeQuery'
import type { ScaleSeries } from '../../workers/compareProtocol'
import { decadeDomain, decadeTicks, logScale, SLIDER_MAX_ROWS, type LogScale } from './chartScale'

/** The chart's drawing box, in SVG user units; it scales with its container. */
export const CHART = { width: 640, height: 280, left: 52, right: 16, top: 14, bottom: 30 } as const

/** From just under the smallest measured size to the slider's end. */
export const X_DOMAIN: [number, number] = [10, SLIDER_MAX_ROWS]

/** The engine refuses a run past this much work; the chart marks where each query would hit it. */
export const ENGINE_LIMIT = DEFAULT_MAX_WORK

export type ChartLine = {
  slot: number
  /** Through the real runs: drawn solid. */
  measured: string
  /** From the last real run to the end of the axis: drawn dashed. */
  projected: string | null
}

export type ChartModel = {
  x: LogScale
  y: LogScale
  xTicks: number[]
  yTicks: number[]
  yDomain: [number, number]
  lines: ChartLine[]
  /** Pixel height of the engine limit, when the chart shows work. */
  limitY: number | null
}

export type ChartInput = { slot: number; series: ScaleSeries }

const round = (value: number) => Math.round(value * 10) / 10

/** Scales, ticks and line paths for the Break-it chart. */
export function buildChartModel(inputs: readonly ChartInput[], metric: CostMetric): ChartModel {
  const values = inputs.flatMap(({ series }) => {
    const measured = series.points.map((point) => point.cost[metric])
    const end = projectCost(series.points, metric, X_DOMAIN[1])
    return end ? [...measured, end.value] : measured
  })
  if (metric === 'work') values.push(ENGINE_LIMIT)
  const yDomain = decadeDomain(values)
  const x = logScale(X_DOMAIN, [CHART.left, CHART.width - CHART.right])
  const y = logScale(yDomain, [CHART.height - CHART.bottom, CHART.top])
  // Zero cost has no place on a log axis; it sits on the bottom edge.
  const yOf = (value: number) => round(y.map(Math.max(value, yDomain[0])))

  const lines = inputs.flatMap(({ slot, series }): ChartLine[] => {
    const points = [...series.points].sort((a, b) => a.rows - b.rows)
    const last = points.at(-1)
    if (!last) return []
    const measured = points
      .map(
        (point, index) =>
          `${index === 0 ? 'M' : 'L'}${round(x.map(point.rows))} ${yOf(point.cost[metric])}`,
      )
      .join(' ')
    const end = projectCost(points, metric, X_DOMAIN[1])
    const projected =
      end && last.rows < X_DOMAIN[1]
        ? `M${round(x.map(last.rows))} ${yOf(last.cost[metric])} L${round(x.map(X_DOMAIN[1]))} ${yOf(end.value)}`
        : null
    return [{ slot, measured, projected }]
  })

  return {
    x,
    y,
    xTicks: decadeTicks(X_DOMAIN),
    yTicks: decadeTicks(yDomain, 6),
    yDomain,
    lines,
    limitY: metric === 'work' ? yOf(ENGINE_LIMIT) : null,
  }
}
