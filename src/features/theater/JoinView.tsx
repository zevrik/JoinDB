import type { PlanNode } from '../../engine/query/types'
import type { SourceSnapshot } from '../../workers/queryProtocol'
import { formatCell, formatCount } from './format'
import type { HashView, Lane, MergeView, JoinView as JoinViewModel } from './joinState'
import styles from './JoinView.module.css'

type JoinViewProps = {
  view: JoinViewModel | null
  sources: readonly SourceSnapshot[]
  /** Joins that run as nested loops although another algorithm was picked. */
  stayedNested: readonly PlanNode[]
}

/** The hash table or the two sorted inputs of the join that is running, built from its steps. */
export function JoinView({ view, sources, stayedNested }: JoinViewProps) {
  const joined = view ? (sources[view.level]?.alias ?? '') : ''
  return (
    <>
      {stayedNested.length > 0 && (
        <p className={styles.note} role="note">
          The join with {stayedNested.map((node) => joinedName(node, sources)).join(' and ')} stays
          a nested loop: a hash or merge join needs an <code>=</code> between the tables in ON, and
          an index lookup already avoids re-reading the table.
        </p>
      )}
      {view?.kind === 'hash' && <HashTable view={view} joined={joined} />}
      {view?.kind === 'merge' && <MergeLanes view={view} joined={joined} />}
    </>
  )
}

function joinedName(node: PlanNode, sources: readonly SourceSnapshot[]): string {
  const source = sources[Number(node.id.split(':')[1])]
  if (!source) return node.label
  return source.alias === source.table ? source.table : `${source.table} ${source.alias}`
}

function HashTable({ view, joined }: { view: HashView; joined: string }) {
  return (
    <section className={styles.panel} aria-label="Hash table">
      <header className={styles.header}>
        <h3 className={styles.title}>Hash table {view.name ?? `on ${joined}`}</h3>
        <span className={styles.meta}>
          {formatCount(view.built)} {view.built === 1 ? 'row' : 'rows'} of {joined} filed
          {view.probe && ` · looking up ${formatCell(view.probe.key)}`}
        </span>
      </header>
      <ol className={styles.buckets}>
        {view.buckets.map((bucket, index) => (
          <li
            key={index}
            className={styles.bucket}
            data-probed={bucket.probed || undefined}
            aria-label={`Bucket ${index}${bucket.probed ? ', probed' : ''}`}
          >
            <span className={styles.bucketId}>{index}</span>
            {bucket.entries.map((entry) => (
              <span key={entry.rowId} className={styles.entry} data-tone={entry.tone}>
                <span className={styles.rowId}>#{entry.rowId + 1}</span> {formatCell(entry.key)}
              </span>
            ))}
            {bucket.hidden > 0 && <span className={styles.more}>+{bucket.hidden}</span>}
          </li>
        ))}
      </ol>
      {view.probe?.bucket === null && (
        <p className={styles.caption}>A NULL key is in no bucket: it never matches.</p>
      )}
    </section>
  )
}

function MergeLanes({ view, joined }: { view: MergeView; joined: string }) {
  return (
    <section className={styles.panel} aria-label="Merge join">
      <header className={styles.header}>
        <h3 className={styles.title}>Merge join: both sides sorted on the join key</h3>
      </header>
      {view.outer && view.inner ? (
        <div className={styles.lanes}>
          <SortedLane title="Rows so far" lane={view.outer} rowLabel="input row" />
          <SortedLane title={joined} lane={view.inner} rowLabel="#" />
        </div>
      ) : (
        <p className={styles.caption}>Reading both inputs before sorting them.</p>
      )}
    </section>
  )
}

function SortedLane({ title, lane, rowLabel }: { title: string; lane: Lane; rowLabel: string }) {
  return (
    <div className={styles.lane}>
      <p className={styles.laneTitle}>
        {title} <span className={styles.meta}>{formatCount(lane.count)} sorted</span>
      </p>
      <ol className={styles.laneRows} aria-label={`${title}, sorted`}>
        {lane.before > 0 && <li className={styles.more}>{formatCount(lane.before)} before</li>}
        {lane.entries.map((entry) => (
          <li
            key={entry.id}
            className={styles.entry}
            data-tone={entry.tone}
            data-current={entry.current || undefined}
            aria-current={entry.current ? 'true' : undefined}
          >
            {formatCell(entry.key)}
            <span className={styles.rowId}>
              {rowLabel === '#' ? `#${entry.id + 1}` : `${rowLabel} ${entry.id + 1}`}
            </span>
          </li>
        ))}
        {lane.after > 0 && <li className={styles.more}>{formatCount(lane.after)} more</li>}
      </ol>
    </div>
  )
}
