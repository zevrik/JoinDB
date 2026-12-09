import { BaseEdge, getBezierPath, type Edge, type EdgeProps } from '@xyflow/react'
import { useReducedMotion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { formatCount } from './format'
import styles from './PlanTree.module.css'

export type FlowEdgeData = {
  /** Changes every time a row travels this edge; null while none does. */
  pulse: number | null
  /** Rows that crossed this edge over the whole run. */
  rows: number | null
}

export type PlanFlowEdge = Edge<FlowEdgeData, 'flow'>

/** Shorter than a step at 1×, so one dot finishes before the next leaves. */
const DOT_SECONDS = 0.35

/** An edge between operators, with a dot running along it whenever a row moves. */
export function FlowEdge(props: EdgeProps<PlanFlowEdge>) {
  const { id, data, markerEnd } = props
  const [path, labelX, labelY] = getBezierPath(props)
  const reduceMotion = useReducedMotion()
  const flowing = data?.pulse !== null && data?.pulse !== undefined

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        className={flowing ? styles.edgeFlowing : styles.edge}
        style={flowing ? { stroke: 'var(--color-scanned)' } : undefined}
      />
      {data?.rows !== null && data?.rows !== undefined && (
        <text x={labelX} y={labelY - 6} className={styles.edgeLabel} textAnchor="middle">
          {formatCount(data.rows)} rows
        </text>
      )}
      {flowing && !reduceMotion && <Dot key={data.pulse} path={path} />}
    </>
  )
}

/** SMIL runs the dot along the exact edge path; it starts hidden until the animation begins. */
function Dot({ path }: { path: string }) {
  const dot = useRef<SVGCircleElement>(null)
  const motion = useRef<SVGAnimateMotionElement>(null)
  const fade = useRef<SVGAnimateElement>(null)

  useEffect(() => {
    // jsdom has no SMIL; there the dot simply stays hidden.
    if (typeof motion.current?.beginElement !== 'function') return
    motion.current.beginElement()
    fade.current?.beginElement()
    dot.current?.setAttribute('visibility', 'visible')
  }, [])

  return (
    <circle ref={dot} r={4} className={styles.dot} visibility="hidden" aria-hidden="true">
      <animateMotion
        ref={motion}
        dur={`${DOT_SECONDS}s`}
        begin="indefinite"
        fill="freeze"
        path={path}
      />
      <animate
        ref={fade}
        attributeName="opacity"
        values="1;1;0"
        dur={`${DOT_SECONDS}s`}
        begin="indefinite"
        fill="freeze"
      />
    </circle>
  )
}
