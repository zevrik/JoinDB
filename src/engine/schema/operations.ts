import { sameIdentifier } from './identifiers'
import type { Column, IdFactory, Schema, Table } from './types'

/** Immutable edits used by the card editor. Renames keep foreign keys pointing at the right place. */

export function addTable(schema: Schema, createId: IdFactory): { schema: Schema; table: Table } {
  const table: Table = {
    id: createId(),
    name: uniqueName(
      'new_table',
      schema.tables.map((t) => t.name),
    ),
    columns: [newColumn(createId, { name: 'id', dataType: 'INTEGER', primaryKey: true })],
  }
  return { schema: { tables: [...schema.tables, table] }, table }
}

export function renameTable(schema: Schema, tableId: string, name: string): Schema {
  const table = schema.tables.find((t) => t.id === tableId)
  if (!table) return schema
  const oldName = table.name

  return {
    tables: schema.tables.map((t) => ({
      ...(t.id === tableId ? { ...t, name } : t),
      columns: t.columns.map((column) =>
        column.references && sameIdentifier(column.references.table, oldName)
          ? { ...column, references: { ...column.references, table: name } }
          : column,
      ),
    })),
  }
}

export function removeTable(schema: Schema, tableId: string): Schema {
  const table = schema.tables.find((t) => t.id === tableId)
  if (!table) return schema
  return {
    tables: schema.tables
      .filter((t) => t.id !== tableId)
      .map((t) => ({
        ...t,
        columns: t.columns.map((column) =>
          column.references && sameIdentifier(column.references.table, table.name)
            ? { ...column, references: null }
            : column,
        ),
      })),
  }
}

export function addColumn(
  schema: Schema,
  tableId: string,
  createId: IdFactory,
): { schema: Schema; column: Column | null } {
  const table = schema.tables.find((t) => t.id === tableId)
  if (!table) return { schema, column: null }
  const column = newColumn(createId, {
    name: uniqueName(
      'new_column',
      table.columns.map((c) => c.name),
    ),
  })
  return {
    schema: updateTable(schema, tableId, (t) => ({ ...t, columns: [...t.columns, column] })),
    column,
  }
}

export type ColumnPatch = Partial<Omit<Column, 'id'>>

export function updateColumn(
  schema: Schema,
  tableId: string,
  columnId: string,
  patch: ColumnPatch,
): Schema {
  const table = schema.tables.find((t) => t.id === tableId)
  const column = table?.columns.find((c) => c.id === columnId)
  if (!table || !column) return schema

  const updated = updateTable(schema, tableId, (t) => ({
    ...t,
    columns: t.columns.map((c) => (c.id === columnId ? { ...c, ...patch } : c)),
  }))

  if (patch.name === undefined || patch.name === column.name) return updated

  const newName = patch.name
  return {
    tables: updated.tables.map((t) => ({
      ...t,
      columns: t.columns.map((c) =>
        c.references &&
        sameIdentifier(c.references.table, table.name) &&
        sameIdentifier(c.references.column, column.name)
          ? { ...c, references: { ...c.references, column: newName } }
          : c,
      ),
    })),
  }
}

export function removeColumn(schema: Schema, tableId: string, columnId: string): Schema {
  const table = schema.tables.find((t) => t.id === tableId)
  const column = table?.columns.find((c) => c.id === columnId)
  if (!table || !column) return schema

  return {
    tables: schema.tables.map((t) => ({
      ...t,
      columns: t.columns
        .filter((c) => !(t.id === tableId && c.id === columnId))
        .map((c) =>
          c.references &&
          sameIdentifier(c.references.table, table.name) &&
          sameIdentifier(c.references.column, column.name)
            ? { ...c, references: null }
            : c,
        ),
    })),
  }
}

function updateTable(schema: Schema, tableId: string, update: (table: Table) => Table): Schema {
  return { tables: schema.tables.map((t) => (t.id === tableId ? update(t) : t)) }
}

function newColumn(createId: IdFactory, fields: Partial<Omit<Column, 'id'>>): Column {
  return {
    id: createId(),
    name: 'column',
    dataType: 'TEXT',
    primaryKey: false,
    unique: false,
    notNull: false,
    defaultValue: null,
    references: null,
    ...fields,
  }
}

/** `base`, then `base_2`, `base_3`, ... skipping names already taken (case-insensitively). */
export function uniqueName(base: string, taken: readonly string[]): string {
  const lower = new Set(taken.map((name) => name.toLowerCase()))
  if (!lower.has(base.toLowerCase())) return base
  let n = 2
  while (lower.has(`${base}_${n}`.toLowerCase())) n += 1
  return `${base}_${n}`
}
