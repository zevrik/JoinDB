import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { generateSchemaSql } from '../../engine/schema/generateSchemaSql'
import * as ops from '../../engine/schema/operations'
import { parseSchemaSql, type SchemaParseError } from '../../engine/schema/parseSchemaSql'
import { reconcileIds } from '../../engine/schema/reconcileIds'
import { EMPTY_SCHEMA, type IdFactory, type Schema } from '../../engine/schema/types'
import { changedLines } from '../../lib/lineDiff'
import { nextFreePosition, type XYPosition } from './layout'

export type SqlFlash = { lines: number[]; key: number }

export type SchemaState = {
  schema: Schema
  positions: Record<string, XYPosition>
  /** The SQL panel's text. Written by the user, or regenerated after a card edit. */
  sql: string
  /** Set while the SQL panel's text does not parse; the cards keep the last valid schema. */
  parseError: SchemaParseError | null
  warnings: string[]
  /** Lines of `sql` to flash after a card edit. `key` changes on every edit to restart the flash. */
  flash: SqlFlash | null
}

export type SchemaActions = {
  addTable: () => string
  renameTable: (tableId: string, name: string) => void
  removeTable: (tableId: string) => void
  addColumn: (tableId: string) => string | null
  updateColumn: (tableId: string, columnId: string, patch: ops.ColumnPatch) => void
  removeColumn: (tableId: string, columnId: string) => void
  /** The user typed in the SQL panel. Parsing happens later, in `applySql`. */
  editSql: (sql: string) => void
  /** Parses the SQL panel's text into the cards. */
  applySql: () => void
  /** Replaces the SQL panel's text and parses it straight away. */
  loadSql: (sql: string) => void
  moveTable: (tableId: string, position: XYPosition) => void
  /** Swaps in a whole schema, e.g. from a saved project or a share link. */
  replaceSchema: (schema: Schema, positions: Record<string, XYPosition>) => void
}

export type SchemaStore = SchemaState & SchemaActions

const INITIAL_STATE: SchemaState = {
  schema: EMPTY_SCHEMA,
  positions: {},
  sql: '',
  parseError: null,
  warnings: [],
  flash: null,
}

export function createSchemaStore(createId: IdFactory = () => crypto.randomUUID()) {
  return createStore<SchemaStore>()((set, get) => {
    /** Every card edit ends here: the SQL is regenerated and the lines that changed flash. */
    const commitFromCards = (schema: Schema) => {
      const { sql: previousSql, flash, positions } = get()
      const sql = generateSchemaSql(schema)
      set({
        schema,
        sql,
        positions: placeNewTables(schema, positions),
        parseError: null,
        warnings: [],
        flash: { lines: changedLines(previousSql, sql), key: (flash?.key ?? 0) + 1 },
      })
    }

    return {
      ...INITIAL_STATE,

      addTable: () => {
        const { schema, table } = ops.addTable(get().schema, createId)
        commitFromCards(schema)
        return table.id
      },

      renameTable: (tableId, name) => commitFromCards(ops.renameTable(get().schema, tableId, name)),

      removeTable: (tableId) => commitFromCards(ops.removeTable(get().schema, tableId)),

      addColumn: (tableId) => {
        const { schema, column } = ops.addColumn(get().schema, tableId, createId)
        if (!column) return null
        commitFromCards(schema)
        return column.id
      },

      updateColumn: (tableId, columnId, patch) =>
        commitFromCards(ops.updateColumn(get().schema, tableId, columnId, patch)),

      removeColumn: (tableId, columnId) =>
        commitFromCards(ops.removeColumn(get().schema, tableId, columnId)),

      editSql: (sql) => set({ sql }),

      applySql: () => {
        const { sql, schema: previous, positions } = get()
        const result = parseSchemaSql(sql, createId)
        if (!result.ok) {
          set({ parseError: result.error })
          return
        }
        const schema = reconcileIds(previous, result.schema)
        set({
          schema,
          positions: placeNewTables(schema, positions),
          parseError: null,
          warnings: result.warnings,
        })
      },

      loadSql: (sql) => {
        set({ sql })
        get().applySql()
      },

      moveTable: (tableId, position) =>
        set((state) => ({ positions: { ...state.positions, [tableId]: position } })),

      replaceSchema: (schema, positions) =>
        set({
          schema,
          positions: placeNewTables(schema, positions),
          sql: generateSchemaSql(schema),
          parseError: null,
          warnings: [],
          flash: null,
        }),
    }
  })
}

/** Keeps positions of tables that still exist and finds a free spot for each new one. */
function placeNewTables(
  schema: Schema,
  positions: Record<string, XYPosition>,
): Record<string, XYPosition> {
  const next: Record<string, XYPosition> = {}
  for (const table of schema.tables) {
    const existing = positions[table.id]
    if (existing) next[table.id] = existing
  }
  for (const table of schema.tables) {
    if (!next[table.id]) next[table.id] = nextFreePosition(Object.values(next))
  }
  return next
}

/** The app-wide Schema Studio store. Tests create their own with `createSchemaStore`. */
export const schemaStore = createSchemaStore()

export function useSchemaStore<T>(selector: (state: SchemaStore) => T): T {
  return useStore(schemaStore, selector)
}
