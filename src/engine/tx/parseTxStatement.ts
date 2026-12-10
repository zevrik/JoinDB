import type { BoundExpr } from '../query/bindQuery'
import { formatExpr } from '../query/formatExpr'
import { parseQuery, toExpr } from '../query/parseQuery'
import type { SelectQuery } from '../query/types'
import {
  asArray,
  asRecord,
  asString,
  PARSER_OPTIONS,
  sqlParser,
  toParseError,
} from '../parsing/sqlParser'
import { bindRowExpr, columnIndex, type TableShape } from './rowExpr'
import { TxError, type SelectColumn, type TxStatement } from './types'

const LITERAL_NULL: BoundExpr = { kind: 'literal', value: null }

/** Parses one statement and checks it against the tables. Throws a `TxError` it can explain. */
export function parseTxStatement(sql: string, tables: readonly TableShape[]): TxStatement {
  try {
    return readStatement(sql, tables)
  } catch (caught) {
    if (caught instanceof TxError) throw caught
    throw new TxError(toParseError(caught).message)
  }
}

function readStatement(sql: string, tables: readonly TableShape[]): TxStatement {
  const ast: unknown = sqlParser.astify(sql, PARSER_OPTIONS)
  const nodes = asArray(ast).length > 0 ? asArray(ast) : [ast]
  if (nodes.length !== 1) throw new TxError('Write one statement at a time.')
  const node = asRecord(nodes[0])

  switch (node?.type) {
    case 'transaction':
      return readTransaction(node)
    case 'select':
      return readSelect(parseQuery(sql), tables)
    case 'update':
      return readUpdate(node, tables)
    case 'insert':
      return readInsert(node, tables)
    case 'delete':
      return readDelete(node, tables)
  }
  throw new TxError(
    'The playground runs BEGIN, COMMIT, ROLLBACK, SELECT, INSERT, UPDATE and DELETE.',
  )
}

function readTransaction(node: Record<string, unknown>): TxStatement {
  const action = asString(asRecord(asRecord(node.expr)?.action)?.value)?.toLowerCase()
  if (action === 'begin' || action === 'start') return { kind: 'begin' }
  if (action === 'commit' || action === 'end') return { kind: 'commit' }
  if (action === 'rollback') return { kind: 'rollback' }
  throw new TxError('Use BEGIN, COMMIT or ROLLBACK.')
}

function findTable(tables: readonly TableShape[], name: string | null): TableShape {
  const wanted = name?.toLowerCase()
  const table = tables.find((candidate) => candidate.name.toLowerCase() === wanted)
  if (!table) {
    const known = tables.map((candidate) => candidate.name).join(', ') || 'none'
    throw new TxError(`Unknown table ${name ?? ''}. Tables here: ${known}.`)
  }
  return table
}

/** The first table a statement names, as `{ table, as }`. */
function tableOf(items: unknown): { name: string | null; alias: string | null } {
  const first = asRecord(asArray(items)[0])
  return { name: asString(first?.table), alias: asString(first?.as) }
}

function readSelect(query: SelectQuery, tables: readonly TableShape[]): TxStatement {
  const [from, ...joins] = query.from
  if (!from) throw new TxError('Say which table to read, as in SELECT * FROM accounts.')
  if (joins.length > 0) throw new TxError('The playground reads one table at a time: no joins.')
  if (query.groupBy.length > 0 || query.having)
    throw new TxError('GROUP BY is not supported in the playground.')
  if (query.orderBy.length > 0 || query.limit !== null || query.offset > 0)
    throw new TxError('Rows come back in table order here: no ORDER BY, LIMIT or OFFSET.')
  if (query.distinct) throw new TxError('DISTINCT is not supported in the playground.')

  const table = findTable(tables, from.table)
  const bind = (expr: Parameters<typeof bindRowExpr>[0]) => bindRowExpr(expr, table, from.alias)
  const columns: SelectColumn[] = query.columns.flatMap((item) => {
    if (item.kind === 'star') {
      return table.columns.map((name, index) => ({
        label: name,
        expr: { kind: 'column', source: 0, columnId: String(index), name } as const,
      }))
    }
    const expr = bind(item.expr)
    const label =
      item.alias ??
      (item.expr.kind === 'column'
        ? item.expr.name
        : formatExpr(expr, (c) => (c.kind === 'column' ? c.name : '')))
    return [{ label, expr }]
  })
  return {
    kind: 'select',
    table: table.name,
    columns,
    where: query.where ? bind(query.where) : null,
  }
}

function readUpdate(node: Record<string, unknown>, tables: readonly TableShape[]): TxStatement {
  if (asArray(node.from).length > 0) throw new TxError('UPDATE … FROM is not supported here.')
  const { name, alias } = tableOf(node.table)
  const table = findTable(tables, name)
  const set = asArray(node.set).map((item) => {
    const entry = asRecord(item)
    const column =
      asString(entry?.column) ?? asString(asRecord(asRecord(entry?.column)?.expr)?.value)
    if (!column) throw new TxError('Could not read the SET list.')
    return {
      column: columnIndex(table, column),
      value: bindRowExpr(toExpr(entry?.value), table, alias),
    }
  })
  if (set.length === 0) throw new TxError('UPDATE needs a SET list.')
  return {
    kind: 'update',
    table: table.name,
    set,
    where: node.where ? bindRowExpr(toExpr(node.where), table, alias) : null,
  }
}

function readDelete(node: Record<string, unknown>, tables: readonly TableShape[]): TxStatement {
  const { name, alias } = tableOf(node.from)
  const table = findTable(tables, name)
  return {
    kind: 'delete',
    table: table.name,
    where: node.where ? bindRowExpr(toExpr(node.where), table, alias) : null,
  }
}

function readInsert(node: Record<string, unknown>, tables: readonly TableShape[]): TxStatement {
  const table = findTable(tables, tableOf(node.table).name)
  const values = asRecord(node.values)
  if (values?.type !== 'values') throw new TxError('INSERT needs a VALUES list.')

  const named = asArray(node.columns).map((column) => {
    const name = asString(column) ?? asString(asRecord(column)?.value)
    if (!name) throw new TxError('Could not read the column list.')
    return columnIndex(table, name)
  })
  const targets = named.length > 0 ? named : table.columns.map((_, index) => index)

  const rows = asArray(values.values).map((item) => {
    const exprs = asArray(asRecord(item)?.value).map((value) =>
      bindRowExpr(toExpr(value), null, null),
    )
    if (exprs.length !== targets.length) {
      throw new TxError(`Each VALUES row needs ${targets.length} values, one per column.`)
    }
    const row = table.columns.map(() => LITERAL_NULL)
    targets.forEach((column, position) => {
      row[column] = exprs[position] ?? LITERAL_NULL
    })
    return row
  })
  return { kind: 'insert', table: table.name, rows }
}
