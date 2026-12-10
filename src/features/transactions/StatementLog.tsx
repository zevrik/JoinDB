import { useEffect, useRef } from 'react'
import type { QueryResult, StatementRecord, Wait } from '../../engine/tx/types'
import styles from './StatementLog.module.css'
import { describeTarget, formatValue } from './describe'

type StatementLogProps = {
  statements: readonly StatementRecord[]
  waits: readonly Wait[]
  emptyText: string
}

function ResultTable({ result }: { result: QueryResult }) {
  if (result.rows.length === 0) return null
  return (
    <div className={styles.result}>
      <table>
        <thead>
          <tr>
            {result.columns.map((column, index) => (
              <th key={index} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.rows.map((row, rowIndex) => (
            <tr key={result.rowIds[rowIndex] ?? rowIndex}>
              {row.map((value, index) => (
                <td key={index}>
                  {value === null ? <span className={styles.null}>NULL</span> : formatValue(value)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Outcome({ record, wait }: { record: StatementRecord; wait: Wait | undefined }) {
  const { outcome } = record
  switch (outcome.status) {
    case 'done':
      return (
        <>
          <p className={styles.message}>{outcome.message}</p>
          {outcome.result && <ResultTable result={outcome.result} />}
        </>
      )
    case 'waiting':
      return (
        <p className={styles.message}>
          Waiting for {wait?.holders.join(' and ') ?? 'a lock'}
          {wait && ` (${wait.mode} on ${describeTarget(wait.target)})`}
        </p>
      )
    case 'queued':
      return <p className={styles.message}>Queued behind the statement above</p>
    case 'skipped':
      return <p className={styles.message}>Not run: an earlier statement failed</p>
    case 'error':
      return <p className={styles.message}>{outcome.message}</p>
  }
}

/** A session's statements in the order they ran, each with what came of it. */
export function StatementLog({ statements, waits, emptyText }: StatementLogProps) {
  const end = useRef<HTMLLIElement>(null)
  const last = statements.at(-1)
  const lastKey = last ? `${last.id}${last.outcome.status}` : ''
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'nearest' })
  }, [lastKey])

  if (statements.length === 0) return <p className={styles.empty}>{emptyText}</p>
  return (
    <ol className={styles.log} aria-label="Statements">
      {statements.map((record) => (
        <li key={record.id} className={styles.item} data-status={record.outcome.status}>
          <div className={styles.head}>
            <code className={styles.sql}>{record.sql}</code>
            <span className={styles.step}>step {record.tick}</span>
          </div>
          <Outcome
            record={record}
            wait={waits.find((wait) => wait.statementId === record.id && wait.to === null)}
          />
        </li>
      ))}
      <li ref={end} aria-hidden="true" className={styles.end} />
    </ol>
  )
}
