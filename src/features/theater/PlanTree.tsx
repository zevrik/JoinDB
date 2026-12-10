import '@xyflow/react/dist/style.css'
import { MarkerType, ReactFlow, useReactFlow } from '@xyflow/react'
import { useReducedMotion } from 'motion/react'
import { useEffect, useMemo } from 'react'
import type { NodeStats, PlanNode } from '../../engine/query/types'
import { FlowEdge, type PlanFlowEdge } from './FlowEdge'
import { layoutPlan, NODE_HEIGHT, NODE_WIDTH, type PlanGraph } from './planGraph'
import { PlanNodeCard, type PlanFlowNode } from './PlanNodeCard'
import styles from './PlanTree.module.css'

const NODE_TYPES = { plan: PlanNodeCard }
const EDGE_TYPES = { flow: FlowEdge }
const FIT = { padding: 0.12, maxZoom: 1 } as const

type PlanTreeProps = {
  plan: readonly PlanNode[]
  stats: Readonly<Record<string, NodeStats>>
  /** The node of the current step. */
  activeNode: string | null
  /** The edge a row travels at this step, and a number that changes with every step. */
  flowing: string | null
  pulse: number
  selected: string | null
  onSelect: (id: string) => void
}

/** The plan as a tree of operators, rows flowing left to right into the result. */
export function PlanTree({
  plan,
  stats,
  activeNode,
  flowing,
  pulse,
  selected,
  onSelect,
}: PlanTreeProps) {
  const graph: PlanGraph = useMemo(() => layoutPlan(plan), [plan])

  const nodes = plan.map<PlanFlowNode>((node) => ({
    id: node.id,
    type: 'plan',
    position: graph.positions[node.id] ?? { x: 0, y: 0 },
    data: {
      node,
      stats: stats[node.id],
      active: node.id === activeNode,
      selected: node.id === selected,
      onSelect,
    },
    // A fixed size: this flow is read-only, so React Flow's measuring would have nowhere to go.
    width: NODE_WIDTH,
    height: NODE_HEIGHT,
    draggable: false,
    selectable: false,
  }))

  const edges = graph.edges.map<PlanFlowEdge>((edge) => ({
    ...edge,
    type: 'flow',
    data: { pulse: edge.id === flowing ? pulse : null, rows: stats[edge.source]?.rowsOut ?? null },
    // The tree's edge colour (a CSS variable set on the container), so arrowheads match the lines.
    markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--xy-edge-stroke)' },
  }))

  return (
    <div className={styles.tree}>
      <ReactFlow<PlanFlowNode, PlanFlowEdge>
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        forceColorMode="dark"
        fitView
        fitViewOptions={FIT}
        minZoom={0.3}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        zoomOnScroll={false}
        preventScrolling={false}
        deleteKeyCode={null}
        aria-label="Query plan tree"
      >
        <RefitOnChange signature={plan.map((node) => `${node.id}:${node.kind}`).join('|')} />
      </ReactFlow>
    </div>
  )
}

/** Fits the view again when operators come or go, once React Flow has measured them. */
function RefitOnChange({ signature }: { signature: string }) {
  const { fitView } = useReactFlow()
  const reduceMotion = useReducedMotion()
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      void fitView({ ...FIT, duration: reduceMotion ? 0 : 300 })
    })
    return () => cancelAnimationFrame(frame)
  }, [signature, fitView, reduceMotion])
  return null
}
