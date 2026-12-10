import '@xyflow/react/dist/style.css'
import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  useNodesState,
  type Edge,
  type OnNodeDrag,
} from '@xyflow/react'
import { useReducedMotion } from 'motion/react'
import { useEffect, useMemo, useRef } from 'react'
import { foreignKeyEdges } from './foreignKeyEdges'
import styles from './SchemaCanvas.module.css'
import { useSchemaStore } from './schemaStore'
import { TableNode, type TableFlowNode } from './TableNode'
import { FIT_DURATION_MS, FIT_VIEW_OPTIONS } from './viewportFit'
import { ViewportFitter } from './ViewportFitter'

const NODE_TYPES = { table: TableNode }

export function SchemaCanvas() {
  const tables = useSchemaStore((s) => s.schema.tables)
  const positions = useSchemaStore((s) => s.positions)
  const moveTable = useSchemaStore((s) => s.moveTable)
  const [nodes, setNodes, onNodesChange] = useNodesState<TableFlowNode>([])
  const tableIds = useMemo(() => tables.map((table) => table.id), [tables])
  const reduceMotion = useReducedMotion()
  // Fit view keeps the tables framed as the canvas resizes, until the user pans or zooms.
  const follow = useRef(false)
  const stopFollowing = () => {
    follow.current = false
  }

  // Nodes carry only identity and position; each card reads its table from the store, so editing
  // a column never rebuilds the node list. Add and remove nodes when tables come and go.
  useEffect(() => {
    setNodes((previous) => {
      const unchanged =
        previous.length === tables.length && previous.every((n, i) => n.id === tables[i]?.id)
      if (unchanged) return previous
      return tables.map(
        (table) =>
          previous.find((node) => node.id === table.id) ?? {
            id: table.id,
            type: 'table',
            position: positions[table.id] ?? { x: 0, y: 0 },
            data: { tableId: table.id },
          },
      )
    })
  }, [tables, positions, setNodes])

  const edges = useMemo<Edge[]>(
    () =>
      foreignKeyEdges(tables).map((edge) => ({
        ...edge,
        animated: true,
        markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--color-relation)' },
        className: styles.edge,
      })),
    [tables],
  )

  const handleDragStop: OnNodeDrag<TableFlowNode> = (_event, _node, draggedNodes) => {
    for (const node of draggedNodes) moveTable(node.id, node.position)
  }

  return (
    <div className={styles.canvas}>
      <ReactFlow<TableFlowNode>
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        onNodesChange={onNodesChange}
        onNodeDragStop={handleDragStop}
        forceColorMode="dark"
        minZoom={0.2}
        nodesConnectable={false}
        deleteKeyCode={null}
        // Programmatic moves (fits) carry no event; any user pan or zoom does.
        onMoveStart={(event) => event && stopFollowing()}
        aria-label="Schema canvas"
      >
        <Background gap={24} />
        <Controls
          showInteractive={false}
          fitViewOptions={{ ...FIT_VIEW_OPTIONS, duration: reduceMotion ? 0 : FIT_DURATION_MS }}
          onFitView={() => {
            follow.current = true
          }}
          onZoomIn={stopFollowing}
          onZoomOut={stopFollowing}
        />
        <ViewportFitter tableIds={tableIds} followRef={follow} />
      </ReactFlow>
    </div>
  )
}
