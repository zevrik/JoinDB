import { quoteIdentifier, sameIdentifier } from './identifiers'
import type { Column, Schema, Table } from './types'

/**
 * Turns a schema into `CREATE TABLE` statements. Tables that others reference come first, so the
 * script runs top to bottom on databases that check foreign keys at creation time. Otherwise the
 * original table order is kept.
 */
export function generateSchemaSql(schema: Schema): string {
  return orderByDependencies(schema.tables).map(generateCreateTable).join('\n\n')
}

export function generateCreateTable(table: Table): string {
  const primaryKeyColumns = table.columns.filter((column) => column.primaryKey)
  const inlinePrimaryKey = primaryKeyColumns.length === 1

  const lines = table.columns.map((column) => `  ${columnDefinition(column, inlinePrimaryKey)}`)
  if (primaryKeyColumns.length > 1) {
    const names = primaryKeyColumns.map((column) => quoteIdentifier(column.name)).join(', ')
    lines.push(`  PRIMARY KEY (${names})`)
  }

  return `CREATE TABLE ${quoteIdentifier(table.name)} (\n${lines.join(',\n')}\n);`
}

function columnDefinition(column: Column, inlinePrimaryKey: boolean): string {
  const parts = [quoteIdentifier(column.name), column.dataType]
  if (column.primaryKey && inlinePrimaryKey) parts.push('PRIMARY KEY')
  if (column.notNull) parts.push('NOT NULL')
  if (column.unique) parts.push('UNIQUE')
  if (column.defaultValue !== null) parts.push(`DEFAULT ${column.defaultValue}`)
  if (column.references) {
    const { table, column: target } = column.references
    parts.push(`REFERENCES ${quoteIdentifier(table)} (${quoteIdentifier(target)})`)
  }
  return parts.join(' ')
}

/** Stable topological sort: a table comes after the tables it references. Cycles keep their order. */
export function orderByDependencies(tables: readonly Table[]): Table[] {
  const remaining = [...tables]
  const ordered: Table[] = []

  const dependsOnRemaining = (table: Table): boolean =>
    table.columns.some(
      (column) =>
        column.references !== null &&
        !sameIdentifier(column.references.table, table.name) &&
        remaining.some((other) => sameIdentifier(other.name, column.references?.table ?? '')),
    )

  while (remaining.length > 0) {
    const index = remaining.findIndex((table) => !dependsOnRemaining(table))
    // A cycle: no table is free, so emit the first one and carry on in the original order.
    const [next] = remaining.splice(index === -1 ? 0 : index, 1)
    if (next) ordered.push(next)
  }

  return ordered
}
