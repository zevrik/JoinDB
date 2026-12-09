import type { PlanNode } from '../../engine/query/types'
import styles from './PlanStrip.module.css'

type PlanStripProps = {
  plan: readonly PlanNode[]
  /** The node of the current step, lit up while it works. */
  activeNode: string | null
}

/** The operators in execution order. The full plan tree comes with the Index Lab (Phase 4). */
export function PlanStrip({ plan, activeNode }: PlanStripProps) {
  return (
    <ol className={styles.strip} aria-label="Query plan">
      {plan.map((node) => (
        <li
          key={node.id}
          className={styles.node}
          data-kind={node.kind}
          data-active={node.id === activeNode || undefined}
          aria-current={node.id === activeNode ? 'step' : undefined}
          title={node.detail ?? undefined}
        >
          <span className={styles.label}>{node.label}</span>
          {node.detail && <span className={styles.detail}>{node.detail}</span>}
        </li>
      ))}
    </ol>
  )
}
