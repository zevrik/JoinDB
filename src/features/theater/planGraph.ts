import type { PlanNode, Step } from '../../engine/query/types'

export const NODE_WIDTH = 220
export const NODE_HEIGHT = 84
const COLUMN_GAP = 56
const ROW_GAP = 24

export type PlanEdge = { id: string; source: string; target: string }

export type PlanGraph = {
  positions: Record<string, { x: number; y: number }>
  edges: PlanEdge[]
  /** The node each node sends its rows to; the last node has none. */
  parents: Record<string, string>
}

const edgeId = (source: string, target: string) => `${source}->${target}`

/**
 * Lays the plan out as a tree with rows flowing left to right: tables on the left, the result on
 * the right. Leaves take one row each, in input order; a parent sits level with its children.
 */
export function layoutPlan(plan: readonly PlanNode[]): PlanGraph {
  const byId = new Map(plan.map((node) => [node.id, node]))
  const root = plan.at(-1)
  const positions: PlanGraph['positions'] = {}
  const parents: PlanGraph['parents'] = {}
  const edges: PlanEdge[] = plan.flatMap((node) =>
    node.inputs.map((input) => ({ id: edgeId(input, node.id), source: input, target: node.id })),
  )
  if (!root) return { positions, edges, parents }

  const depth = new Map<string, number>()
  const measure = (id: string, level: number) => {
    depth.set(id, level)
    for (const input of byId.get(id)?.inputs ?? []) measure(input, level + 1)
  }
  measure(root.id, 0)
  const maxDepth = Math.max(...depth.values())

  let nextRow = 0
  const place = (id: string): number => {
    const node = byId.get(id)
    const inputs = node?.inputs ?? []
    const rows = inputs.map((input) => {
      parents[input] = id
      return place(input)
    })
    const row =
      rows.length > 0 ? rows.reduce((sum, value) => sum + value, 0) / rows.length : nextRow++
    positions[id] = {
      x: (maxDepth - (depth.get(id) ?? 0)) * (NODE_WIDTH + COLUMN_GAP),
      y: row * (NODE_HEIGHT + ROW_GAP),
    }
    return row
  }
  place(root.id)
  return { positions, edges, parents }
}

/**
 * The edge a row travels along at this step, if any: a read row goes up from its scan, a match
 * leaves its join, a kept row leaves the filter, and an emitted row arrives at the result.
 */
export function flowingEdge(
  step: Step | null,
  graph: PlanGraph,
  plan: readonly PlanNode[],
): string | null {
  if (!step) return null
  const leaving = (node: string) => {
    const parent = graph.parents[node]
    return parent ? edgeId(node, parent) : null
  }
  switch (step.type) {
    case 'scan':
    case 'build':
    case 'match':
      return leaving(step.node)
    case 'filter':
      return step.passed ? leaving(step.node) : null
    case 'emit': {
      const input = plan.find((node) => node.id === step.node)?.inputs[0]
      return input ? edgeId(input, step.node) : null
    }
    case 'probe':
    case 'sort':
      return null
  }
}
