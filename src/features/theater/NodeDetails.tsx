import type { NodeStats, PlanNode, Step } from '../../engine/query/types'
import type { SourceSnapshot } from '../../workers/queryProtocol'
import { describeStep } from './describeStep'
import { formatCount } from './format'
import type { RowTone } from './frames'
import styles from './NodeDetails.module.css'

type NodeDetailsProps = {
  node: PlanNode
  stats: NodeStats | undefined
  steps: readonly Step[]
  /** Steps applied so far; only those are listed. */
  position: number
  sources: readonly SourceSnapshot[]
  onClose: () => void
}

/** Recent rows shown per operator; enough to see the pattern without a wall of text. */
const RECENT = 8

function toneOf(step: Step): RowTone | undefined {
  if (step.type === 'scan') return 'scanned'
  if (step.type === 'filter') return step.passed ? 'matched' : 'discarded'
  if (step.type === 'match' || step.type === 'emit') return 'matched'
  return undefined
}

function recentSteps(steps: readonly Step[], position: number, nodeId: string): Step[] {
  const found: Step[] = []
  for (let index = Math.min(position, steps.length) - 1; index >= 0; index -= 1) {
    const step = steps[index]
    if (step?.node === nodeId) found.push(step)
    if (found.length === RECENT) break
  }
  return found
}

/** One operator up close: the rows it took in and passed on, and what it did most recently. */
export function NodeDetails({ node, stats, steps, position, sources, onClose }: NodeDetailsProps) {
  const recent = recentSteps(steps, position, node.id)

  return (
    <aside className={styles.panel} aria-label={`Details of ${node.label}`}>
      <header className={styles.header}>
        <h3 className={styles.title}>{node.label}</h3>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close details">
          ×
        </button>
      </header>
      {node.detail && <p className={styles.detail}>{node.detail}</p>}

      {stats && (
        <dl className={styles.stats}>
          <div>
            <dt>Rows in</dt>
            <dd>{formatCount(stats.rowsIn)}</dd>
          </div>
          <div>
            <dt>Rows out</dt>
            <dd>{formatCount(stats.rowsOut)}</dd>
          </div>
        </dl>
      )}

      <h4 className={styles.subtitle}>Latest here</h4>
      {recent.length > 0 ? (
        <ol className={styles.steps}>
          {recent.map((step, index) => (
            <li key={index} data-tone={toneOf(step)}>
              {describeStep(step, sources)}
            </li>
          ))}
        </ol>
      ) : (
        <p className={styles.empty}>
          {['sort', 'aggregate', 'distinct', 'limit'].includes(node.kind)
            ? 'This operator works on all its rows at once, so it has no row-by-row steps.'
            : 'Nothing yet at this point of the playback.'}
        </p>
      )}
    </aside>
  )
}
