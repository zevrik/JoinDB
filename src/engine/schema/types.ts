/** A foreign key on a single column, pointing at a column of another (or the same) table by name. */
export type ForeignKeyRef = {
  table: string
  column: string
}

export type Column = {
  /** Stable identity for the UI. Never written to SQL. */
  id: string
  name: string
  /** SQL type as written, upper-cased, e.g. `VARCHAR(255)` or `DECIMAL(10, 2)`. */
  dataType: string
  primaryKey: boolean
  unique: boolean
  notNull: boolean
  /** Raw SQL expression, e.g. `0`, `'active'`, `CURRENT_TIMESTAMP`. `null` means no default. */
  defaultValue: string | null
  references: ForeignKeyRef | null
}

export type Table = {
  /** Stable identity for the UI. Never written to SQL. */
  id: string
  name: string
  columns: Column[]
}

export type Schema = {
  tables: Table[]
}

export type IdFactory = () => string

export const EMPTY_SCHEMA: Schema = { tables: [] }
