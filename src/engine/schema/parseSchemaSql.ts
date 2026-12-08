import nodeSqlParser from 'node-sql-parser/build/postgresql.js'
import type { Column, ForeignKeyRef, IdFactory, Schema, Table } from './types'

export type SchemaParseError = {
  message: string
  /** 1-based line of the problem, when the parser knows it. */
  line: number | null
}

export type SchemaParseResult =
  { ok: true; schema: Schema; warnings: string[] } | { ok: false; error: SchemaParseError }

const parser = new nodeSqlParser.Parser()

/**
 * Parses `CREATE TABLE` statements into a schema. Other statements and unsupported constraints
 * (CHECK, composite UNIQUE or FOREIGN KEY) are skipped with a warning, so pasting a full dump works.
 */
export function parseSchemaSql(sql: string, createId: IdFactory): SchemaParseResult {
  let ast: unknown
  try {
    ast = parser.astify(sql, { database: 'PostgresQL' })
  } catch (caught) {
    return { ok: false, error: toParseError(caught) }
  }

  const statements = Array.isArray(ast) ? ast : [ast]
  const warnings: string[] = []
  const tables: Table[] = []

  for (const statement of statements) {
    const node = asRecord(statement)
    if (node?.type !== 'create' || node.keyword !== 'table') {
      warnings.push(`Skipped a ${String(node?.type ?? 'unknown').toUpperCase()} statement.`)
      continue
    }
    const table = parseCreateTable(node, createId, warnings)
    if (table) tables.push(table)
  }

  return { ok: true, schema: { tables }, warnings }
}

function parseCreateTable(
  node: Record<string, unknown>,
  createId: IdFactory,
  warnings: string[],
): Table | null {
  const name = asString(asRecord(asArray(node.table)[0])?.table)
  if (!name) {
    warnings.push('Skipped a CREATE TABLE without a table name.')
    return null
  }

  const columns: Column[] = []
  const constraints: Record<string, unknown>[] = []

  for (const definition of asArray(node.create_definitions)) {
    const def = asRecord(definition)
    if (def?.resource === 'column') {
      const column = parseColumn(def, createId)
      if (column) columns.push(column)
    } else if (def?.resource === 'constraint') {
      constraints.push(def)
    }
  }

  for (const constraint of constraints) {
    applyTableConstraint(name, constraint, columns, warnings)
  }

  return { id: createId(), name, columns }
}

function parseColumn(def: Record<string, unknown>, createId: IdFactory): Column | null {
  const name = columnRefName(def.column)
  if (!name) return null

  const defaultNode = asRecord(def.default_val)?.value
  const hasDefault = defaultNode !== undefined && defaultNode !== null

  return {
    id: createId(),
    name,
    dataType: dataTypeToSql(asRecord(def.definition)),
    primaryKey: isPresent(def.primary_key),
    unique: isPresent(def.unique),
    notNull: asRecord(def.nullable)?.type === 'not null',
    defaultValue: hasDefault ? parser.exprToSQL(defaultNode, { database: 'PostgresQL' }) : null,
    references: parseReference(def.reference_definition),
  }
}

function applyTableConstraint(
  tableName: string,
  constraint: Record<string, unknown>,
  columns: Column[],
  warnings: string[],
): void {
  const type = asString(constraint.constraint_type)?.toLowerCase()
  const names = asArray(constraint.definition).map(columnRefName)
  const findColumn = (columnName: string | null) =>
    columns.find((column) => column.name.toLowerCase() === columnName?.toLowerCase())

  if (type === 'primary key') {
    for (const columnName of names) {
      const column = findColumn(columnName)
      if (column) column.primaryKey = true
    }
    return
  }

  if (type === 'unique' && names.length === 1) {
    const column = findColumn(names[0] ?? null)
    if (column) column.unique = true
    return
  }

  if (type === 'foreign key' && names.length === 1) {
    const column = findColumn(names[0] ?? null)
    const reference = parseReference(constraint.reference_definition)
    if (column && reference) column.references = reference
    return
  }

  warnings.push(
    `Skipped an unsupported ${type?.toUpperCase() ?? 'table'} constraint on ${tableName}.`,
  )
}

function parseReference(value: unknown): ForeignKeyRef | null {
  const reference = asRecord(value)
  if (!reference) return null
  const table = asString(asRecord(asArray(reference.table)[0])?.table)
  const targetColumns = asArray(reference.definition)
  const column = columnRefName(targetColumns[0])
  if (!table || !column || targetColumns.length !== 1) return null
  return { table, column }
}

function dataTypeToSql(definition: Record<string, unknown> | null): string {
  if (!definition) return ''
  let type = asString(definition.dataType)?.toUpperCase() ?? ''

  const length = definition.length
  const scale = definition.scale
  if (typeof length === 'number') {
    type += typeof scale === 'number' ? `(${length}, ${scale})` : `(${length})`
  }

  const suffix = asArray(definition.suffix).filter((part) => typeof part === 'string')
  if (suffix.length > 0) type += ` ${suffix.join(' ').toUpperCase()}`
  if (definition.array) type += '[]'
  return type
}

function columnRefName(value: unknown): string | null {
  const expr = asRecord(asRecord(asRecord(value)?.column)?.expr)
  return asString(expr?.value)
}

function toParseError(caught: unknown): SchemaParseError {
  const error = asRecord(caught)
  const location = asRecord(asRecord(error?.location)?.start)
  const line = typeof location?.line === 'number' ? location.line : null
  const message = asString(error?.message) ?? 'Could not parse the SQL.'
  return { message: shortenParserMessage(message), line }
}

/** The parser lists every token it expected; keep the message readable. */
function shortenParserMessage(message: string): string {
  const found = /but (.+) found\.?$/.exec(message)
  return found ? `Unexpected ${found[1]}.` : message
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null
}

/** The parser sets constraint keys to `null` or leaves them out when the constraint is absent. */
function isPresent(value: unknown): boolean {
  return value !== null && value !== undefined
}
