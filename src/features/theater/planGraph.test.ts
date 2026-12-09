import { describe, expect, it } from 'vitest'
import type { PlanNode } from '../../engine/query/types'
import { flowingEdge, layoutPlan, NODE_HEIGHT, NODE_WIDTH } from './planGraph'

const node = (id: string, inputs: string[] = []): PlanNode => ({
  id,
  kind: 'scan',
  label: id,
  detail: null,
  inputs,
})

/** A 2-table join with a filter: the left-deep shape the engine builds. */
const plan = [
  node('scan:0'),
  node('scan:1'),
  node('join:1', ['scan:0', 'scan:1']),
  node('filter:where', ['join:1']),
  node('project', ['filter:where']),
]

describe('layoutPlan', () => {
  it('puts tables on the left, the result on the right, and a join between its inputs', () => {
    const { positions, edges, parents } = layoutPlan(plan)
    const column = NODE_WIDTH + 56
    const row = NODE_HEIGHT + 24
    expect(positions).toEqual({
      'scan:0': { x: 0, y: 0 },
      'scan:1': { x: 0, y: row },
      'join:1': { x: column, y: row / 2 },
      'filter:where': { x: column * 2, y: row / 2 },
      project: { x: column * 3, y: row / 2 },
    })
    expect(edges.map((edge) => edge.id)).toEqual([
      'scan:0->join:1',
      'scan:1->join:1',
      'join:1->filter:where',
      'filter:where->project',
    ])
    expect(parents['scan:1']).toBe('join:1')
    expect(parents.project).toBeUndefined()
  })

  it('handles an empty plan', () => {
    expect(layoutPlan([])).toEqual({ positions: {}, edges: [], parents: {} })
  })
})

describe('flowingEdge', () => {
  const graph = layoutPlan(plan)

  it('follows each row along the edge it travels', () => {
    expect(flowingEdge({ type: 'scan', node: 'scan:1', table: 'p', rowId: 0 }, graph, plan)).toBe(
      'scan:1->join:1',
    )
    expect(
      flowingEdge({ type: 'match', node: 'join:1', left: 0, right: 0, rows: [0, 0] }, graph, plan),
    ).toBe('join:1->filter:where')
    expect(
      flowingEdge({ type: 'emit', node: 'project', rowId: 0, rows: [0, 0] }, graph, plan),
    ).toBe('filter:where->project')
  })

  it('moves nothing for a dropped row or an index search', () => {
    expect(
      flowingEdge(
        { type: 'filter', node: 'filter:where', rowId: 0, passed: false, rows: [0, 0] },
        graph,
        plan,
      ),
    ).toBeNull()
    expect(
      flowingEdge({ type: 'probe', node: 'scan:1', index: 'i', key: 1 }, graph, plan),
    ).toBeNull()
    expect(flowingEdge(null, graph, plan)).toBeNull()
  })
})
