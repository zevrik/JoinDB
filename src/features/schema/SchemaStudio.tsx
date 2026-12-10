import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Button } from '../../components/Button'
import { EXAMPLE_SCHEMA_SQL } from '../../engine/schema/exampleSchema'
import { PanelResizer } from './PanelResizer'
import { SchemaCanvas } from './SchemaCanvas'
import styles from './SchemaStudio.module.css'
import { useSchemaStore } from './schemaStore'
import { SqlPanel } from './SqlPanel'
import { useSqlPanelLayout } from './useSqlPanelLayout'

const SQL_PANEL_ID = 'schema-sql-panel'

/** Phase 1: table cards on a canvas, kept in two-way sync with a SQL panel. */
export function SchemaStudio() {
  const hasTables = useSchemaStore((s) => s.schema.tables.length > 0)
  const addTable = useSchemaStore((s) => s.addTable)
  const loadSql = useSchemaStore((s) => s.loadSql)
  const panel = useSqlPanelLayout()
  const [resizing, setResizing] = useState(false)

  // Hiding the panel takes focus away with it, so hand focus to the control that brings it back.
  const showButton = useRef<HTMLButtonElement>(null)
  const hideButton = useRef<HTMLButtonElement>(null)
  const moveFocus = useRef(false)
  useEffect(() => {
    if (!moveFocus.current) return
    moveFocus.current = false
    const target = panel.open ? hideButton.current : showButton.current
    target?.focus({ preventScroll: true })
  }, [panel.open])

  const toggle = (open: boolean) => {
    moveFocus.current = true
    panel.setOpen(open)
  }

  return (
    <div
      ref={panel.studioRef}
      className={styles.studio}
      data-resizing={resizing || undefined}
      style={{ '--sql-width': `${panel.width}px` } as CSSProperties}
    >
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

        {!panel.open && (
          <Button
            ref={showButton}
            variant="secondary"
            className={styles.showPanel}
            aria-label="Show SQL panel"
            aria-expanded="false"
            aria-controls={SQL_PANEL_ID}
            onClick={() => toggle(true)}
          >
            <svg className={styles.icon} viewBox="0 0 16 16" aria-hidden="true">
              <path d="M10 3.5 5.5 8l4.5 4.5" />
            </svg>
            SQL
          </Button>
        )}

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

      {panel.open && (
        <PanelResizer
          width={panel.width}
          maxWidth={panel.maxWidth}
          controls={SQL_PANEL_ID}
          onResize={panel.setWidth}
          onReset={panel.resetWidth}
          onDraggingChange={setResizing}
        />
      )}

      <div className={styles.panelSlot} data-open={panel.open} inert={!panel.open}>
        <div className={styles.panelInner}>
          <SqlPanel id={SQL_PANEL_ID} onCollapse={() => toggle(false)} collapseRef={hideButton} />
        </div>
      </div>
    </div>
  )
}
