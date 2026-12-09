import type { IndexReport } from '../../workers/queryProtocol'
import styles from './IndexCostList.module.css'

type IndexCostListProps = { reports: readonly IndexReport[] }

const formatCount = (count: number) => count.toLocaleString('en-US')

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024).toLocaleString('en-US')} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** What each index costs to keep: the disk it takes and the extra work on every INSERT. */
export function IndexCostList({ reports }: IndexCostListProps) {
  if (reports.length === 0) return null
  return (
    <section className={styles.list} aria-label="Index costs">
      <h3 className={styles.title}>What the indexes cost</h3>
      {reports.map(({ name, used, cost }) => (
        <article key={name} className={styles.item}>
          <header className={styles.itemHeader}>
            <span className={styles.name}>{name}</span>
            <span className={styles.badge} data-used={used || undefined}>
              {used ? 'used by this query' : 'not used'}
            </span>
          </header>
          <dl className={styles.facts}>
            <div>
              <dt>Storage</dt>
              <dd>
                ~{formatBytes(cost.bytes)} ({formatCount(cost.pages)} pages, {cost.height}{' '}
                {cost.height === 1 ? 'level' : 'levels'})
              </dd>
            </div>
            <div>
              <dt>Every INSERT</dt>
              <dd>
                +{formatCount(cost.insertComparisons)} comparisons, +{cost.insertPageWrites} page
                write
              </dd>
            </div>
            <div>
              <dt>Building it</dt>
              <dd>~{formatCount(cost.buildComparisons)} comparisons</dd>
            </div>
          </dl>
        </article>
      ))}
      <p className={styles.note}>
        Estimates for a PostgreSQL-style B-tree: 8 KB pages filled to 90%, and a 6-byte row pointer
        plus an 8-byte header beside every key.
      </p>
    </section>
  )
}
