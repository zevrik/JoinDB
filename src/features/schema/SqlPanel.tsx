import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../../components/Button'
import { SqlEditor } from '../../components/SqlEditor'
import { generateSchemaSql } from '../../engine/schema/generateSchemaSql'
import { validateSchema } from '../../engine/schema/validateSchema'
import { downloadTextFile } from '../../lib/download'
import { useSchemaStore } from './schemaStore'
import styles from './SqlPanel.module.css'

/** Wait for a pause in typing before re-parsing, so cards do not flicker on every keystroke. */
const PARSE_DELAY_MS = 400

export function SqlPanel() {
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
    <section className={styles.panel} aria-labelledby="sql-panel-title">
      <header className={styles.header}>
        <h2 id="sql-panel-title" className={styles.title}>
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
          <p className={styles.ok}>
            {hasTables ? 'Cards and SQL are in sync.' : 'Paste CREATE TABLE statements here.'}
          </p>
        )}
      </footer>
    </section>
  )
}
