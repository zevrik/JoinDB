import initSqlJs, { type Database, type SqlValue } from 'sql.js'
import type { Dataset, Value } from '../engine/data/types'
import { generateSchemaSql } from '../engine/schema/generateSchemaSql'
import type { Schema } from '../engine/schema/types'

/** A fresh SQLite database holding the same rows as the dataset, for cross-checks in tests. */
export async function loadIntoSqlite(schema: Schema, dataset: Dataset): Promise<Database> {
  const SQL = await initSqlJs()
  const database = new SQL.Database()
  database.run(generateSchemaSql(schema))
  for (const data of dataset.tables) {
    const table = schema.tables.find((candidate) => candidate.id === data.tableId)
    if (!table) continue
    const marks = table.columns.map(() => '?').join(', ')
    const insert = database.prepare(
      `INSERT INTO ${table.name} (${table.columns.map((c) => c.name).join(', ')}) VALUES (${marks})`,
    )
    for (let row = 0; row < data.rowCount; row += 1) {
      insert.run(table.columns.map((column) => toSql(data.columns[column.id]?.[row] ?? null)))
    }
    insert.free()
  }
  return database
}

function toSql(value: Value): SqlValue {
  return typeof value === 'boolean' ? (value ? 1 : 0) : value
}

/** SQLite has no booleans and stores floats with full precision; compare on common ground. */
export function normalizeRows(
  rows: readonly (readonly (Value | SqlValue)[])[],
): (string | number | null)[][] {
  return rows.map((row) =>
    row.map((value) => {
      if (typeof value === 'boolean') return value ? 1 : 0
      if (typeof value === 'number') return Number(value.toPrecision(12))
      if (value instanceof Uint8Array) return String(value)
      return value
    }),
  )
}

/** Rows in a fixed order, for comparing results whose order SQL leaves open. */
export const sortRows = (rows: (string | number | null)[][]) =>
  [...rows].sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1))
