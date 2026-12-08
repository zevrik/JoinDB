import { sameIdentifier } from './identifiers'
import type { Schema } from './types'

export type SchemaIssue = {
  severity: 'error' | 'warning'
  message: string
  tableId: string
  columnId?: string
}

/** Problems that would make the generated SQL fail, or foreign keys that cannot work. */
export function validateSchema(schema: Schema): SchemaIssue[] {
  const issues: SchemaIssue[] = []
  const seenTables = new Map<string, string>()

  for (const table of schema.tables) {
    const tableName = table.name.trim()
    const label = tableName || '(unnamed table)'

    if (!tableName) {
      issues.push({ severity: 'error', message: 'A table has no name.', tableId: table.id })
    } else if (seenTables.has(tableName.toLowerCase())) {
      issues.push({
        severity: 'error',
        message: `There are two tables named "${tableName}".`,
        tableId: table.id,
      })
    } else {
      seenTables.set(tableName.toLowerCase(), table.id)
    }

    if (table.columns.length === 0) {
      issues.push({ severity: 'error', message: `${label} has no columns.`, tableId: table.id })
    }

    const seenColumns = new Set<string>()
    for (const column of table.columns) {
      const columnName = column.name.trim()
      const at = { tableId: table.id, columnId: column.id }
      const where = `${label}.${columnName || '(unnamed column)'}`

      if (!columnName) {
        issues.push({ severity: 'error', message: `A column in ${label} has no name.`, ...at })
      } else if (seenColumns.has(columnName.toLowerCase())) {
        issues.push({
          severity: 'error',
          message: `${label} has two columns named "${columnName}".`,
          ...at,
        })
      } else {
        seenColumns.add(columnName.toLowerCase())
      }

      if (!column.dataType.trim()) {
        issues.push({ severity: 'error', message: `${where} has no type.`, ...at })
      }

      if (column.references) {
        const { table: targetTable, column: targetColumn } = column.references
        const target = schema.tables.find((t) => sameIdentifier(t.name, targetTable))
        const targetCol = target?.columns.find((c) => sameIdentifier(c.name, targetColumn))

        if (!target) {
          issues.push({
            severity: 'error',
            message: `${where} references table "${targetTable}", which does not exist.`,
            ...at,
          })
        } else if (!targetCol) {
          issues.push({
            severity: 'error',
            message: `${where} references ${target.name}.${targetColumn}, which does not exist.`,
            ...at,
          })
        } else if (!targetCol.primaryKey && !targetCol.unique) {
          issues.push({
            severity: 'warning',
            message: `${where} references ${target.name}.${targetCol.name}, which is not a primary key or unique.`,
            ...at,
          })
        }
      }
    }
  }

  return issues
}
