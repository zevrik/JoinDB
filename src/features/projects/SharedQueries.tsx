import { indexName } from '../../engine/index/types'
import type { ProjectSnapshot } from '../../lib/projectSnapshot'
import styles from './SharedProject.module.css'

const ALGORITHM_NAMES = { nested: 'nested loops', hash: 'hash joins', merge: 'merge joins' }

/** The queries of each tab and the indexes, as the owner left them. */
export function SharedQueries({ snapshot }: { snapshot: ProjectSnapshot }) {
  const { queries, indexes, schema } = snapshot
  const indexNames = indexes.flatMap(({ tableId, columnId }) => {
    const table = schema.tables.find((candidate) => candidate.id === tableId)
    const column = table?.columns.find((candidate) => candidate.id === columnId)
    return table && column ? [indexName(table.name, column.name)] : []
  })
  const blocks = [
    {
      label: `Queries tab (joins as ${ALGORITHM_NAMES[queries.joinAlgorithm]})`,
      sql: queries.theater,
    },
    ...(queries.compare ?? []).map((sql, index) => ({ label: `Compare, query ${index + 1}`, sql })),
    { label: 'Optimize tab', sql: queries.optimizer },
  ].filter((block): block is { label: string; sql: string } => block.sql !== null)

  return (
    <div className={styles.queries}>
      <p className={styles.note}>
        Indexes: {indexNames.length > 0 ? indexNames.join(', ') : 'none'}.
      </p>
      {blocks.length === 0 && (
        <p className={styles.note}>No queries were written; each tab suggests one when forked.</p>
      )}
      {blocks.map((block) => (
        <figure key={block.label} className={styles.query}>
          <figcaption className={styles.meta}>{block.label}</figcaption>
          <pre className={styles.sql}>{block.sql}</pre>
        </figure>
      ))}
    </div>
  )
}
