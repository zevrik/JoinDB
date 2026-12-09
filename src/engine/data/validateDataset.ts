import { sameIdentifier } from '../schema/identifiers'
import type { Column, Schema, Table } from '../schema/types'
import type { DataIssue, Dataset, Value } from './types'
import { valueKey } from './valueKey'

/**
 * Checks generated rows against the schema's constraints: NOT NULL, PRIMARY KEY, UNIQUE and every
 * foreign key. An empty list means the dataset is valid.
 */
export function validateDataset(schema: Schema, dataset: Dataset): DataIssue[] {
  const issues: DataIssue[] = []
  const parentKeys = new Map<string, Set<Value>>()

  const keysOf = (table: Table, column: Column): Set<Value> => {
    const cacheKey = `${table.id}\u0001${column.id}`
    let keys = parentKeys.get(cacheKey)
    if (!keys) {
      const values = dataset.tables.find((data) => data.tableId === table.id)?.columns[column.id]
      keys = new Set((values ?? []).filter((value) => value !== null))
      parentKeys.set(cacheKey, keys)
    }
    return keys
  }

  for (const data of dataset.tables) {
    const table = schema.tables.find((candidate) => candidate.id === data.tableId)
    if (!table) continue
    const primaryKey = table.columns.filter((column) => column.primaryKey)
    const report = (message: string, column?: Column) =>
      issues.push({ severity: 'error', message, tableId: table.id, columnId: column?.id })

    for (const column of table.columns) {
      const label = `${table.name}.${column.name}`
      const values = data.columns[column.id] ?? []
      const present = values.filter((value) => value !== null)

      const nulls = values.length - present.length
      if ((column.notNull || column.primaryKey) && nulls > 0) {
        report(`${label} has ${count(nulls)} empty values but is NOT NULL.`, column)
      }

      if (column.unique || (column.primaryKey && primaryKey.length === 1)) {
        const repeats = present.length - new Set(present).size
        if (repeats > 0)
          report(`${label} has ${count(repeats)} repeated values but must be unique.`, column)
      }

      const ref = column.references
      if (ref) {
        const parent = schema.tables.find((candidate) => sameIdentifier(candidate.name, ref.table))
        const target = parent?.columns.find((candidate) =>
          sameIdentifier(candidate.name, ref.column),
        )
        const keys = parent && target ? keysOf(parent, target) : new Set<Value>()
        const orphans = present.filter((value) => !keys.has(value)).length
        if (orphans > 0) {
          report(
            `${label} has ${count(orphans)} values with no matching ${ref.table}.${ref.column}.`,
            column,
          )
        }
      }
    }

    if (primaryKey.length > 1) {
      const columns = primaryKey.map((column) => data.columns[column.id] ?? [])
      const keyOf = (row: number) =>
        columns.map((values) => valueKey(values[row] ?? null)).join('\u0001')
      const keys = new Set(Array.from({ length: data.rowCount }, (_, row) => keyOf(row)))
      const repeats = data.rowCount - keys.size
      if (repeats > 0) {
        const names = primaryKey.map((column) => column.name).join(', ')
        report(`${table.name} has ${count(repeats)} repeated (${names}) keys.`)
      }
    }
  }

  return issues
}

function count(n: number): string {
  return n.toLocaleString('en-US')
}
