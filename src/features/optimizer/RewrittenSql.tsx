import { useMemo } from 'react'
import { changedLines } from '../../lib/lineDiff'
import styles from './RewrittenSql.module.css'

type RewrittenSqlProps = {
  /** The original, printed the same way as the rewrite. */
  original: string
  sql: string
}

/** The rewritten query with the lines it changed marked. */
export function RewrittenSql({ original, sql }: RewrittenSqlProps) {
  const changed = useMemo(() => new Set(changedLines(original, sql)), [original, sql])
  return (
    <pre className={styles.sql} aria-label="Rewritten query">
      {sql.split('\n').map((line, index) => (
        <span
          key={index}
          className={styles.line}
          data-changed={changed.has(index + 1) || undefined}
        >
          {line}
          {'\n'}
        </span>
      ))}
    </pre>
  )
}
