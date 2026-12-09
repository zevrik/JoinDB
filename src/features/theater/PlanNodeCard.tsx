import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { AnimatePresence, motion } from 'motion/react'
import type { NodeStats, PlanNode } from '../../engine/query/types'
import { formatCount } from './format'
import styles from './PlanTree.module.css'

export type PlanNodeData = {
  node: PlanNode
  stats: NodeStats | undefined
  active: boolean
  selected: boolean
  onSelect: (id: string) => void
}

export type PlanFlowNode = Node<PlanNodeData, 'plan'>

/**
 * One operator. Its id stays the same when an index changes how it reads, so the card morphs in
 * place: the label cross-fades and the frame takes the index colour.
 */
export function PlanNodeCard({ data }: NodeProps<PlanFlowNode>) {
  const { node, stats, active, selected, onSelect } = data
  const indexed = node.kind === 'seek' || node.kind === 'lookup'

  return (
    <motion.div
      layout
      className={styles.card}
      data-indexed={indexed || undefined}
      data-active={active || undefined}
      data-selected={selected || undefined}
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.25 }}
    >
      <Handle
        type="target"
        position={Position.Left}
        isConnectable={false}
        className={styles.handle}
      />
      <button
        type="button"
        className={styles.select}
        onClick={() => onSelect(node.id)}
        aria-pressed={selected}
        aria-current={active ? 'step' : undefined}
      >
        <span className={styles.labelRow}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={node.label}
              className={styles.label}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              {node.label}
            </motion.span>
          </AnimatePresence>
          {indexed && <span className={styles.tag}>index</span>}
        </span>
        {node.detail && <span className={styles.detail}>{node.detail}</span>}
        {stats && (
          <span className={styles.stats}>
            {formatCount(stats.rowsIn)} in → {formatCount(stats.rowsOut)} out
          </span>
        )}
      </button>
      <Handle
        type="source"
        position={Position.Right}
        isConnectable={false}
        className={styles.handle}
      />
    </motion.div>
  )
}
