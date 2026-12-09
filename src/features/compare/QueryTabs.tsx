import { SqlEditor, type LineFlash } from '../../components/SqlEditor'
import { MAX_QUERIES, MIN_QUERIES, type CompareQuery } from './compareStore'
import styles from './QueryTabs.module.css'
import { queryName, seriesStyle } from './series'

type QueryTabsProps = {
  queries: CompareQuery[]
  activeSlot: number
  onSelect: (slot: number) => void
  onAdd: () => void
  onRemove: (slot: number) => void
  onSqlChange: (slot: number, sql: string) => void
  /** The active query's error line, when its last run failed. */
  flash: LineFlash | null
}

/** Two to five queries in tabs, each with its own editor and colour. */
export function QueryTabs({
  queries,
  activeSlot,
  onSelect,
  onAdd,
  onRemove,
  onSqlChange,
  flash,
}: QueryTabsProps) {
  const active = queries.find((query) => query.slot === activeSlot) ?? queries[0]
  const canRemove = queries.length > MIN_QUERIES

  return (
    <div className={styles.tabs}>
      <div className={styles.bar}>
        <div className={styles.list} role="tablist" aria-label="Queries to compare">
          {queries.map((query) => {
            const name = queryName(query.slot)
            const selected = query.slot === active?.slot
            return (
              <div
                key={query.slot}
                className={styles.tab}
                data-selected={selected}
                style={seriesStyle(query.slot)}
              >
                <button
                  type="button"
                  role="tab"
                  id={`compare-tab-${query.slot}`}
                  aria-selected={selected}
                  aria-controls="compare-editor"
                  className={styles.select}
                  onClick={() => onSelect(query.slot)}
                >
                  <span className={styles.swatch} aria-hidden="true" />
                  {name}
                </button>
                {canRemove && (
                  <button
                    type="button"
                    className={styles.remove}
                    aria-label={`Remove ${name}`}
                    onClick={() => onRemove(query.slot)}
                  >
                    ×
                  </button>
                )}
              </div>
            )
          })}
        </div>
        {queries.length < MAX_QUERIES && (
          <button type="button" className={styles.add} onClick={onAdd}>
            + Add query
          </button>
        )}
      </div>

      {active && (
        <div
          className={styles.editor}
          id="compare-editor"
          role="tabpanel"
          aria-labelledby={`compare-tab-${active.slot}`}
        >
          <SqlEditor
            key={active.slot}
            label={`SQL for ${queryName(active.slot)}`}
            value={active.sql}
            onChange={(sql) => onSqlChange(active.slot, sql)}
            flash={flash}
          />
        </div>
      )}
    </div>
  )
}
