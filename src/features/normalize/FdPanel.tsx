import { useId } from 'react'
import type { Value } from '../../engine/data/types'
import { closure, formatFd } from '../../engine/normalize/fds'
import type { FdCheckView } from '../../engine/normalize/report'
import type { Fd } from '../../engine/normalize/types'
import styles from './FdPanel.module.css'
import type { DataReportState } from './useDataReport'

type FdPanelProps = {
  columns: readonly string[]
  text: string
  onTextChange: (text: string) => void
  error: { message: string; line: number | null } | null
  fds: readonly Fd[]
  data: DataReportState
}

const show = (value: Value | undefined) =>
  value === null || value === undefined ? 'NULL' : String(value)

/** "zip = 94105 goes with city = San Francisco and with Oakland." */
function Counterexample({ check, columns }: { check: FdCheckView; columns: readonly string[] }) {
  const [first, second] = check.counterexample ?? [[], []]
  const at = (row: readonly Value[], name: string) => show(row[columns.indexOf(name)])
  const left = check.fd.lhs.map((name) => `${name} = ${at(first, name)}`).join(', ')
  const right = (row: readonly Value[]) =>
    check.fd.rhs.map((name) => `${name} = ${at(row, name)}`).join(', ')
  return (
    <span className={styles.detail}>
      Breaks: {left} goes with {right(first)} and with {right(second)}.
    </span>
  )
}

/** Type the dependencies you know, see each one checked against the rows, and add suggestions. */
export function FdPanel({ columns, text, onTextChange, error, fds, data }: FdPanelProps) {
  const id = useId()
  const report = data.report
  const implied = (fd: Fd) => fd.rhs.every((name) => closure(fd.lhs, fds).has(name))
  const suggestions = (report?.suggestions ?? []).filter((fd) => !implied(fd))
  const add = (fd: Fd) => onTextChange(`${text.replace(/\s*$/, '')}\n${formatFd(fd)}\n`)

  return (
    <section className={styles.panel} aria-label="Functional dependencies">
      <label className={styles.label} htmlFor={id}>
        Functional dependencies
      </label>
      <textarea
        id={id}
        className={styles.editor}
        value={text}
        spellCheck={false}
        rows={6}
        aria-invalid={error ? true : undefined}
        onChange={(event) => onTextChange(event.target.value)}
      />
      {error ? (
        <p className={styles.error} role="alert">
          {error.line ? `Line ${error.line}: ` : ''}
          {error.message}
        </p>
      ) : (
        <p className={styles.hint}>
          Columns: <code>{columns.join(', ')}</code>
        </p>
      )}

      {report && !error && fds.length > 0 && (
        <ul className={styles.checks} aria-label="Checked against the data">
          {report.checks.map((check) => (
            <li key={formatFd(check.fd)} className={styles.check} data-holds={check.holds}>
              <span className={styles.mark} aria-hidden="true">
                {check.holds ? '✓' : '✗'}
              </span>
              <span className={styles.body}>
                <code>{formatFd(check.fd)}</code>
                {check.holds ? (
                  <span className={styles.detail}>Holds in all {report.rowCount} rows.</span>
                ) : (
                  <Counterexample check={check} columns={columns} />
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {data.checking && <p className={styles.hint}>Checking against the data…</p>}
      {data.error && <p className={styles.error}>{data.error}</p>}

      {suggestions.length > 0 && (
        <div className={styles.suggestions}>
          <h3 className={styles.subhead}>The data also supports</h3>
          <ul className={styles.chips}>
            {suggestions.map((fd) => (
              <li key={formatFd(fd)}>
                <button
                  type="button"
                  className={styles.chip}
                  onClick={() => add(fd)}
                  aria-label={`Add ${formatFd(fd)}`}
                >
                  + {formatFd(fd)}
                </button>
              </li>
            ))}
          </ul>
          <p className={styles.hint}>
            A sample can agree by chance: add only what is true of the real world.
          </p>
        </div>
      )}
    </section>
  )
}
