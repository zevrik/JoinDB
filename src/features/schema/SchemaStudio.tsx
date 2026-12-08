import { Button } from '../../components/Button'
import { EXAMPLE_SCHEMA_SQL } from '../../engine/schema/exampleSchema'
import { SchemaCanvas } from './SchemaCanvas'
import styles from './SchemaStudio.module.css'
import { useSchemaStore } from './schemaStore'
import { SqlPanel } from './SqlPanel'

/** Phase 1: table cards on a canvas, kept in two-way sync with a SQL panel. */
export function SchemaStudio() {
  const hasTables = useSchemaStore((s) => s.schema.tables.length > 0)
  const addTable = useSchemaStore((s) => s.addTable)
  const loadSql = useSchemaStore((s) => s.loadSql)

  return (
    <div className={styles.studio}>
      <section className={styles.canvasArea} aria-label="Tables">
        <div className={styles.toolbar}>
          <Button variant="secondary" onClick={() => addTable()}>
            Add table
          </Button>
          {!hasTables && (
            <Button variant="ghost" onClick={() => loadSql(EXAMPLE_SCHEMA_SQL)}>
              Load example
            </Button>
          )}
        </div>

        <SchemaCanvas />

        {!hasTables && (
          <div className={styles.empty}>
            <h1 className={styles.emptyTitle}>No tables yet</h1>
            <p className={styles.emptyText}>
              Paste <code>CREATE TABLE</code> statements into the SQL panel, add a table, or load
              the example shop schema.
            </p>
          </div>
        )}
      </section>

      <SqlPanel />
    </div>
  )
}
