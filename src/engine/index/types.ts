/** A single-column index the user placed, by schema ids so it survives renames. */
export type IndexDef = { tableId: string; columnId: string }

/** The name the plan and the steps show, e.g. idx_orders_status. */
export function indexName(table: string, column: string): string {
  return `idx_${table}_${column}`
}

export function sameIndex(a: IndexDef, b: IndexDef): boolean {
  return a.tableId === b.tableId && a.columnId === b.columnId
}
