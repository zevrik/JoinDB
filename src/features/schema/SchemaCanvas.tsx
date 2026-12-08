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
import { useEffect, useMemo } from 'react'
import { foreignKeyEdges } from './foreignKeyEdges'
import styles from './SchemaCanvas.module.css'
import { useSchemaStore } from './schemaStore'
import { TableNode, type TableFlowNode } from './TableNode'

const NODE_TYPES = { table: TableNode }

export function SchemaCanvas() {
  const tables = useSchemaStore((s) => s.schema.tables)
  const positions = useSchemaStore((s) => s.positions)
  const moveTable = useSchemaStore((s) => s.moveTable)
  const [nodes, setNodes, onNodesChange] = useNodesState<TableFlowNode>([])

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
        markerEnd: { type: MarkerType.ArrowClosed },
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
        fitView
        fitViewOptions={{ maxZoom: 1 }}
        minZoom={0.2}
        nodesConnectable={false}
        deleteKeyCode={null}
        aria-label="Schema canvas"
      >
        <Background gap={24} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  )
}
