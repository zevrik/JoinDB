import { generateSchemaSql } from '../schema/generateSchemaSql'
import { quoteIdentifier } from '../schema/identifiers'
import type { Schema, Table } from '../schema/types'
import type { Dataset, TableData, Value } from './types'

/** Rows per INSERT statement: big enough to load fast, small enough for any database's limits. */
export const INSERT_BATCH = 500

/** A value as a SQL literal. Text is single-quoted with quotes doubled, so it can never end early. */
export function sqlLiteral(value: Value): string {
  if (value === null) return 'NULL'
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE'
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL'
  return `'${value.replaceAll("'", "''")}'`
}

/**
 * The schema's CREATE TABLE statements, then INSERT statements for every generated row. Tables
 * come parents first, so the script runs top to bottom with foreign keys checked.
 */
export function datasetToSql(schema: Schema, dataset: Dataset): string {
  const parts = [generateSchemaSql(schema)]
  for (const data of dataset.tables) {
    const table = schema.tables.find((candidate) => candidate.id === data.tableId)
    if (table) parts.push(...insertStatements(table, data))
  }
  return `${parts.join('\n\n')}\n`
}

function insertStatements(table: Table, data: TableData): string[] {
  const names = table.columns.map((column) => quoteIdentifier(column.name)).join(', ')
  const head = `INSERT INTO ${quoteIdentifier(table.name)} (${names}) VALUES`
  const statements: string[] = []
  for (let start = 0; start < data.rowCount; start += INSERT_BATCH) {
    const rows: string[] = []
    for (let row = start; row < Math.min(start + INSERT_BATCH, data.rowCount); row += 1) {
      const values = table.columns.map((column) => sqlLiteral(cell(data, column.id, row)))
      rows.push(`  (${values.join(', ')})`)
    }
    statements.push(`${head}\n${rows.join(',\n')};`)
  }
  return statements
}

/** Text a spreadsheet would run as a formula; plain numbers such as -5 are left alone. */
const FORMULA_START = /^[=+\-@\t\r]/
const PLAIN_NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/

/**
 * One CSV field (RFC 4180): quoted when it holds a comma, quote or line break. Text that starts
 * like a formula gets a leading apostrophe, so opening a shared project's export in a spreadsheet
 * cannot run anything (OWASP's advice on CSV injection).
 */
export function csvField(value: Value): string {
  if (value === null) return ''
  if (typeof value !== 'string') return String(value)
  const text = FORMULA_START.test(value) && !PLAIN_NUMBER.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** One table as CSV: a header row of column names, then every row, with CRLF line ends. */
export function tableToCsv(table: Table, data: TableData): string {
  const lines = [table.columns.map((column) => csvField(column.name)).join(',')]
  for (let row = 0; row < data.rowCount; row += 1) {
    lines.push(table.columns.map((column) => csvField(cell(data, column.id, row))).join(','))
  }
  return `${lines.join('\r\n')}\r\n`
}

function cell(data: TableData, columnId: string, row: number): Value {
  return data.columns[columnId]?.[row] ?? null
}

/** A safe file name: letters, digits, dots, dashes and underscores only. */
export function fileName(name: string, extension: string): string {
  const base = name
    .trim()
    .replace(/[^\w.-]+/g, '_')
    .replace(/^[._]+|[._]+$/g, '')
    .slice(0, 80)
  return `${base || 'joindb'}.${extension}`
}
