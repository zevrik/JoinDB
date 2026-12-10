import type { Value } from '../data/types'
import { mapColumns, walk, type BoundExpr } from '../query/bindQuery'
import { evaluate, type SourceData } from '../query/evaluate'
import type { Expr } from '../query/types'
import { TxError } from './types'

export type TableShape = { name: string; columns: readonly string[] }

/**
 * Binds an expression to one table's columns, by position. `alias` is the name the statement gave
 * the table, if any. With `table` null, column references are refused, as in VALUES.
 */
export function bindRowExpr(expr: Expr, table: TableShape | null, alias: string | null): BoundExpr {
  const bound = mapColumns(expr, (ref) => {
    if (!table) throw new TxError(`VALUES cannot refer to a column (${ref.name}).`)
    const qualifier = ref.table?.toLowerCase()
    if (qualifier && qualifier !== table.name.toLowerCase() && qualifier !== alias?.toLowerCase()) {
      throw new TxError(`Unknown table ${ref.table}. This statement only reads ${table.name}.`)
    }
    const index = columnIndex(table, ref.name)
    return { kind: 'column', source: 0, columnId: String(index), name: table.columns[index] ?? '' }
  })
  walk(bound, (node) => {
    if (node.kind === 'aggregate')
      throw new TxError('Aggregates like COUNT() are not supported in the playground.')
    if (node.kind === 'inSubquery')
      throw new TxError('Subqueries are not supported in the playground.')
    return true
  })
  return bound
}

export function columnIndex(table: TableShape, name: string): number {
  const wanted = name.toLowerCase()
  const index = table.columns.findIndex((column) => column.toLowerCase() === wanted)
  if (index === -1) throw new TxError(`Table ${table.name} has no column ${name}.`)
  return index
}

const noCount = () => {}

/** The value of a bound expression on one row, with the query engine's SQL semantics. */
export function evaluateOnRow(expr: BoundExpr, values: readonly Value[]): Value {
  const columns: Record<string, Value[]> = {}
  values.forEach((value, index) => {
    columns[String(index)] = [value]
  })
  const source: SourceData = { rowCount: 1, columns }
  return evaluate(expr, { tuple: [0] }, { data: [source], countComparison: noCount })
}
