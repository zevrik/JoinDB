import { sameIdentifier } from '../../engine/schema/identifiers'
import type { Table } from '../../engine/schema/types'

export type ForeignKeyEdge = {
  id: string
  source: string
  sourceHandle: string
  target: string
  targetHandle: string
}

export const columnSourceHandle = (columnId: string) => `${columnId}:out`
export const columnTargetHandle = (columnId: string) => `${columnId}:in`

/** One edge per foreign key, from the referencing column to the referenced column. */
export function foreignKeyEdges(tables: readonly Table[]): ForeignKeyEdge[] {
  const edges: ForeignKeyEdge[] = []
  for (const table of tables) {
    for (const column of table.columns) {
      if (!column.references) continue
      const { table: targetName, column: targetColumnName } = column.references
      const target = tables.find((t) => sameIdentifier(t.name, targetName))
      const targetColumn = target?.columns.find((c) => sameIdentifier(c.name, targetColumnName))
      if (!target || !targetColumn) continue
      edges.push({
        id: `fk:${column.id}`,
        source: table.id,
        sourceHandle: columnSourceHandle(column.id),
        target: target.id,
        targetHandle: columnTargetHandle(targetColumn.id),
      })
    }
  }
  return edges
}
