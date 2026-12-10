import { useEffect, useMemo, useRef, useState, type Ref } from 'react'
import { Button } from '../../components/Button'
import { SqlEditor } from '../../components/SqlEditor'
import { generateSchemaSql } from '../../engine/schema/generateSchemaSql'
import { validateSchema } from '../../engine/schema/validateSchema'
import { downloadTextFile } from '../../lib/download'
import { useSchemaStore } from './schemaStore'
import styles from './SqlPanel.module.css'

/** Wait for a pause in typing before re-parsing, so cards do not flicker on every keystroke. */
const PARSE_DELAY_MS = 400

type SqlPanelProps = {
  id?: string
  /** Shows a button that slides the panel away. */
  onCollapse?: () => void
  collapseRef?: Ref<HTMLButtonElement>
}

export function SqlPanel({ id, onCollapse, collapseRef }: SqlPanelProps) {
  const sql = useSchemaStore((s) => s.sql)
  const flash = useSchemaStore((s) => s.flash)
  const schema = useSchemaStore((s) => s.schema)
  const parseError = useSchemaStore((s) => s.parseError)
  const warnings = useSchemaStore((s) => s.warnings)
  const editSql = useSchemaStore((s) => s.editSql)
  const applySql = useSchemaStore((s) => s.applySql)

  const issues = useMemo(() => validateSchema(schema), [schema])
  const parseTimer = useRef<number | undefined>(undefined)
  const [copied, setCopied] = useState(false)

  useEffect(() => () => window.clearTimeout(parseTimer.current), [])

  const handleChange = (text: string) => {
    editSql(text)
    window.clearTimeout(parseTimer.current)
    parseTimer.current = window.setTimeout(applySql, PARSE_DELAY_MS)
  }

  const exportSql = () => `${generateSchemaSql(schema)}\n`
  const hasTables = schema.tables.length > 0

  const handleCopy = async () => {
    await navigator.clipboard.writeText(exportSql())
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  return (
    <section id={id} className={styles.panel} aria-labelledby="sql-panel-title">
      <header className={styles.header}>
        <h2 id="sql-panel-title" className={styles.title}>
          <svg className={styles.titleIcon} viewBox="0 0 16 16" aria-hidden="true">
            <path d="M5.5 4 2 8l3.5 4M10.5 4 14 8l-3.5 4" />
          </svg>
          SQL
        </h2>
        <div className={styles.actions}>
          <Button variant="ghost" disabled={!hasTables} onClick={() => void handleCopy()}>
            {copied ? 'Copied' : 'Copy'}
          </Button>
          <Button
            variant="secondary"
            disabled={!hasTables}
            onClick={() => downloadTextFile('schema.sql', exportSql(), 'application/sql')}
          >
            Export .sql
          </Button>
          {onCollapse && (
            <Button
              ref={collapseRef}
              variant="ghost"
              className={styles.collapse}
              aria-label="Hide SQL panel"
              aria-expanded="true"
              aria-controls={id}
              title="Hide SQL panel"
              onClick={onCollapse}
            >
              <svg className={styles.icon} viewBox="0 0 16 16" aria-hidden="true">
                <path d="M6 3.5 10.5 8 6 12.5" />
              </svg>
            </Button>
          )}
        </div>
      </header>

      <div className={styles.editor}>
        <SqlEditor value={sql} onChange={handleChange} flash={flash} label="Schema SQL" />
      </div>

      <footer className={styles.status} aria-live="polite">
        {parseError ? (
          <p className={styles.error} role="alert">
            {parseError.line ? `Line ${parseError.line}: ` : ''}
            {parseError.message} The cards show the last version that parsed.
          </p>
        ) : issues.length > 0 || warnings.length > 0 ? (
          <ul className={styles.issues}>
            {issues.map((issue) => (
              <li
                key={`${issue.tableId}:${issue.columnId ?? ''}:${issue.message}`}
                data-severity={issue.severity}
              >
                {issue.message}
              </li>
            ))}
            {warnings.map((warning) => (
              <li key={warning} data-severity="warning">
                {warning}
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.ok} data-state={hasTables ? 'synced' : 'empty'}>
            {hasTables ? 'Cards and SQL are in sync.' : 'Paste CREATE TABLE statements here.'}
          </p>
        )}
      </footer>
    </section>
  )
}
