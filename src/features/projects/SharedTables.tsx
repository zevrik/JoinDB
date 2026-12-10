import type { TableSummary } from '../../engine/data/summarizeDataset'
import type { DataConfig, Value } from '../../engine/data/types'
import { orderByDependencies } from '../../engine/schema/generateSchemaSql'
import type { Column, Schema } from '../../engine/schema/types'
import { ExportButtons } from '../data'
import styles from './SharedProject.module.css'
import type { SharedPreview } from './useSharedPreview'

type SharedTablesProps = {
  schema: Schema
  config: DataConfig
  preview: SharedPreview
}

const formatCount = (count: number) => count.toLocaleString('en-US')
const formatCell = (value: Value) => (value === null ? 'NULL' : String(value))

function flags(column: Column): string[] {
  return [
    column.primaryKey && 'PK',
    column.references && `FK → ${column.references.table}.${column.references.column}`,
    column.unique && 'UNIQUE',
    column.notNull && 'NOT NULL',
  ].filter((flag): flag is string => typeof flag === 'string')
}

/** Keys get the schema cards' badge colours; the other flags stay neutral. */
const flagKind = (flag: string) => (flag === 'PK' ? 'PK' : flag.startsWith('FK') ? 'FK' : undefined)

/** Each table's columns, with the first generated rows under them. */
export function SharedTables({ schema, config, preview }: SharedTablesProps) {
  const summaries = preview.status === 'done' ? preview.summary.tables : []
  return (
    <div className={styles.tables}>
      {orderByDependencies(schema.tables).map((table) => {
        const summary: TableSummary | undefined = summaries.find((s) => s.tableId === table.id)
        return (
          <section key={table.id} className={styles.card} aria-label={`Table ${table.name}`}>
            <header className={styles.cardHeader}>
              <h3 className={styles.cardTitle}>{table.name}</h3>
              <span className={styles.meta}>
                {summary ? `${formatCount(summary.rowCount)} rows` : ''}
              </span>
            </header>
            <ul className={styles.columns}>
              {table.columns.map((column) => (
                <li key={column.id}>
                  <span className={styles.columnName}>{column.name}</span>{' '}
                  <span className={styles.meta}>{column.dataType}</span>
                  {flags(column).map((flag) => (
                    <span key={flag} className={styles.flag} data-kind={flagKind(flag)}>
                      {flag}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
            {summary && summary.preview.length > 0 && (
              <div className={styles.scroll}>
                <table className={styles.preview}>
                  <thead>
                    <tr>
                      {summary.columnIds.map((id) => (
                        <th key={id} scope="col">
                          {table.columns.find((column) => column.id === id)?.name ?? id}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {summary.preview.map((row, index) => (
                      <tr key={index}>
                        {row.map((value, cell) => (
                          <td
                            key={summary.columnIds[cell] ?? cell}
                            data-null={value === null || undefined}
                            data-number={typeof value === 'number' || undefined}
                          >
                            {formatCell(value)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <ExportButtons schema={schema} config={config} name={table.name} table={table} />
          </section>
        )
      })}
    </div>
  )
}
