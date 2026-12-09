import {
  asArray,
  asRecord,
  asString,
  PARSER_OPTIONS,
  sqlParser,
  toParseError,
} from '../parsing/sqlParser'
import {
  QueryError,
  type AggregateName,
  type ArithmeticOp,
  type ComparisonOp,
  type Expr,
  type FromItem,
  type JoinType,
  type OrderItem,
  type SelectItem,
  type SelectQuery,
} from './types'

type Node = Record<string, unknown>

const COMPARISONS: Record<string, ComparisonOp> = {
  '=': '=',
  '!=': '<>',
  '<>': '<>',
  '<': '<',
  '<=': '<=',
  '>': '>',
  '>=': '>=',
}
const ARITHMETIC = new Set<string>(['+', '-', '*', '/', '%'])
const AGGREGATES = new Set<string>(['COUNT', 'SUM', 'AVG', 'MIN', 'MAX'])

/** Parses one SELECT statement. Throws a `QueryError` with a readable message on anything else. */
export function parseQuery(sql: string): SelectQuery {
  let ast: unknown
  try {
    ast = sqlParser.astify(sql, PARSER_OPTIONS)
  } catch (caught) {
    const error = toParseError(caught)
    throw new QueryError(error.message, error.line)
  }

  const statements = asArray(ast).length > 0 ? asArray(ast) : [ast]
  if (statements.length !== 1) throw new QueryError('Run one SELECT statement at a time.')
  const node = asRecord(statements[0])
  if (node?.type !== 'select') {
    throw new QueryError('Only SELECT queries run here. Change the schema in the Schema tab.')
  }
  return toSelect(node)
}

/** Subqueries found while reading the SELECT being parsed; each SELECT gets its own list. */
let subqueries: SelectQuery[] = []

function toSelect(node: Node): SelectQuery {
  const outer = subqueries
  subqueries = []
  try {
    return { ...readSelect(node), subqueries }
  } finally {
    subqueries = outer
  }
}

function readSelect(node: Node): Omit<SelectQuery, 'subqueries'> {
  if (node.with) throw new QueryError('WITH queries are not supported yet.')
  if (node._next || node.set_op)
    throw new QueryError('UNION and other set operations are not supported yet.')
  if (asRecord(node.window)) throw new QueryError('Window functions are not supported yet.')

  const groupNode = node.groupby
  const groupItems = Array.isArray(groupNode) ? groupNode : asArray(asRecord(groupNode)?.columns)

  return {
    distinct: asRecord(node.distinct)?.type === 'DISTINCT',
    columns: asArray(node.columns).map(toSelectItem),
    from: asArray(node.from).map(toFromItem),
    where: node.where ? toExpr(node.where) : null,
    groupBy: groupItems.map(toExpr),
    having: node.having ? toExpr(node.having) : null,
    orderBy: asArray(node.orderby).map(toOrderItem),
    ...toLimit(asRecord(node.limit)),
  }
}

function toSelectItem(value: unknown): SelectItem {
  const item = asRecord(value)
  const expr = asRecord(item?.expr)
  if (expr?.type === 'column_ref' && expr.column === '*') {
    return { kind: 'star', table: identifierOf(expr.table) }
  }
  if (!expr) throw new QueryError('Could not read a selected column.')
  return { kind: 'expr', expr: toExpr(expr), alias: asString(item?.as) }
}

function toFromItem(value: unknown, index: number): FromItem {
  const item = asRecord(value)
  if (!item || item.expr) throw new QueryError('Subqueries in FROM are not supported yet.')
  const table = asString(item.table)
  if (!table) throw new QueryError('Could not read a table name in FROM.')
  if (item.using) throw new QueryError('JOIN … USING is not supported yet. Write the join with ON.')

  const joinText = asString(item.join)?.toUpperCase() ?? null
  let join: JoinType
  if (index === 0) join = 'inner'
  else if (joinText === null || joinText === 'CROSS JOIN') join = 'cross'
  else if (joinText === 'JOIN' || joinText === 'INNER JOIN') join = 'inner'
  else if (joinText === 'LEFT JOIN' || joinText === 'LEFT OUTER JOIN') join = 'left'
  else throw new QueryError(`${joinText} is not supported yet. Use JOIN or LEFT JOIN.`)

  const onNode = asRecord(item.on)
  // The parser folds `JOIN b ON … , c` into the ON clause as a list instead of a new table.
  if (onNode?.type === 'expr_list' && asArray(onNode.value).length > 1) {
    throw new QueryError(
      'A comma after JOIN … ON is not supported. Write the next table as CROSS JOIN or JOIN … ON.',
    )
  }
  const on = onNode ? toExpr(onNode) : null
  if (join === 'inner' && index > 0 && !on) join = 'cross'
  return { table, alias: asString(item.as), join, on }
}

function toOrderItem(value: unknown): OrderItem {
  const item = asRecord(value)
  const nulls = asString(item?.nulls)?.toUpperCase()
  return {
    expr: toExpr(item?.expr),
    descending: asString(item?.type)?.toUpperCase() === 'DESC',
    nulls: nulls === 'NULLS FIRST' ? 'first' : nulls === 'NULLS LAST' ? 'last' : null,
  }
}

function toLimit(limit: Node | null): { limit: number | null; offset: number } {
  const values = asArray(limit?.value).map((value) => {
    const node = asRecord(value)
    if (node?.type !== 'number' || typeof node.value !== 'number' || node.value < 0) {
      throw new QueryError('LIMIT and OFFSET need a whole number, like LIMIT 10.')
    }
    return Math.trunc(node.value)
  })
  if (values.length === 0) return { limit: null, offset: 0 }
  // MySQL's `LIMIT offset, count` has a comma; PostgreSQL's `LIMIT count OFFSET offset` does not.
  if (limit?.seperator === ',') return { limit: values[1] ?? null, offset: values[0] ?? 0 }
  return { limit: values[0] ?? null, offset: values[1] ?? 0 }
}

export function toExpr(value: unknown): Expr {
  const node = asRecord(value)
  if (!node) throw new QueryError('Could not read an expression.')

  switch (node.type) {
    case 'number':
      return { kind: 'literal', value: Number(node.value) }
    case 'single_quote_string':
      // The parser keeps SQL's escape: '' inside quotes stands for one quote.
      return { kind: 'literal', value: String(node.value ?? '').replaceAll("''", "'") }
    case 'string':
      return { kind: 'literal', value: String(node.value ?? '') }
    case 'bool':
      return { kind: 'literal', value: node.value === true }
    case 'null':
      return { kind: 'literal', value: null }
    case 'column_ref':
      return toColumnRef(node)
    case 'unary_expr':
      return toUnary(node)
    case 'binary_expr':
      return toBinary(node)
    case 'function':
      return toFunction(node)
    case 'aggr_func':
      return toAggregate(node)
    case 'expr_list': {
      const items = asArray(node.value)
      if (items.length === 1) return toExpr(items[0])
      break
    }
    case 'case':
      throw new QueryError('CASE expressions are not supported yet.')
    case 'cast':
      throw new QueryError('CAST is not supported yet.')
  }
  if (node.ast) {
    throw new QueryError(
      'Only IN (SELECT …) subqueries are supported yet, not ones used as values.',
    )
  }
  throw new QueryError(`This kind of expression is not supported yet (${String(node.type)}).`)
}

function toColumnRef(node: Node): Expr {
  const column = node.column
  const name =
    typeof column === 'string' ? column : asString(asRecord(asRecord(column)?.expr)?.value)
  if (!name || name === '*')
    throw new QueryError('* can only be used as a whole selected column or in COUNT(*).')
  return { kind: 'column', table: identifierOf(node.table), name }
}

function identifierOf(value: unknown): string | null {
  if (typeof value === 'string') return value || null
  return asString(asRecord(value)?.value)
}

function toUnary(node: Node): Expr {
  const operator = asString(node.operator)?.toUpperCase()
  const operand = toExpr(node.expr)
  if (operator === '-') return { kind: 'negate', operand }
  if (operator === '+') return operand
  if (operator === 'NOT') return { kind: 'not', operand }
  throw new QueryError(`The ${String(operator)} operator is not supported yet.`)
}

function toBinary(node: Node): Expr {
  const operator = asString(node.operator)?.toUpperCase() ?? ''
  if (operator === 'AND' || operator === 'OR') return toLogical(node)

  const comparison = COMPARISONS[operator]
  if (comparison)
    return { kind: 'compare', op: comparison, left: toExpr(node.left), right: toExpr(node.right) }
  if (ARITHMETIC.has(operator)) {
    return {
      kind: 'arithmetic',
      op: operator as ArithmeticOp,
      left: toExpr(node.left),
      right: toExpr(node.right),
    }
  }

  switch (operator) {
    case '||':
      return { kind: 'concat', left: toExpr(node.left), right: toExpr(node.right) }
    case 'LIKE':
    case 'ILIKE':
    case 'NOT LIKE':
    case 'NOT ILIKE':
      return {
        kind: 'like',
        operand: toExpr(node.left),
        pattern: toExpr(node.right),
        negated: operator.startsWith('NOT'),
      }
    case 'IS':
    case 'IS NOT':
      if (asRecord(node.right)?.type !== 'null') {
        throw new QueryError('Only IS NULL and IS NOT NULL are supported. Use = to compare values.')
      }
      return { kind: 'isNull', operand: toExpr(node.left), negated: operator === 'IS NOT' }
    case 'IN':
    case 'NOT IN': {
      const items = asArray(asRecord(node.right)?.value)
      const nested = asRecord(asRecord(items[0])?.ast)
      if (items.length === 1 && nested?.type === 'select') {
        const query = toSelect(nested)
        const subquery = subqueries.push(query) - 1
        return {
          kind: 'inSubquery',
          operand: toExpr(node.left),
          subquery,
          negated: operator === 'NOT IN',
        }
      }
      if (items.some((item) => asRecord(item)?.ast)) {
        throw new QueryError('Only one SELECT can go inside IN ( ).')
      }
      return {
        kind: 'in',
        operand: toExpr(node.left),
        list: items.map(toExpr),
        negated: operator === 'NOT IN',
      }
    }
    case 'BETWEEN':
    case 'NOT BETWEEN': {
      const [low, high] = asArray(asRecord(node.right)?.value)
      return {
        kind: 'between',
        operand: toExpr(node.left),
        low: toExpr(low),
        high: toExpr(high),
        negated: operator === 'NOT BETWEEN',
      }
    }
  }
  throw new QueryError(`The ${operator} operator is not supported yet.`)
}

const isLogical = (node: Node | null): node is Node => {
  const operator = asString(node?.operator)?.toUpperCase()
  return node?.type === 'binary_expr' && (operator === 'AND' || operator === 'OR')
}

/**
 * node-sql-parser 5.4's PostgreSQL grammar gives AND and OR the same precedence, so
 * `a OR b AND c` comes back as `(a OR b) AND c`. Groups the user wrote in parentheses are marked,
 * so each unparenthesized chain is flattened back to its operands and rebuilt with AND binding
 * tighter than OR, as SQL requires.
 */
function toLogical(root: Node): Expr {
  const operands: Node[] = []
  const operators: ('AND' | 'OR')[] = []
  const flatten = (node: Node, isRoot: boolean) => {
    if (isLogical(node) && (isRoot || !node.parentheses)) {
      flatten(asRecord(node.left) ?? {}, false)
      operators.push(asString(node.operator)?.toUpperCase() === 'AND' ? 'AND' : 'OR')
      flatten(asRecord(node.right) ?? {}, false)
    } else {
      operands.push(node)
    }
  }
  flatten(root, true)

  const groups: Expr[][] = [[]]
  operands.forEach((operand, index) => {
    groups.at(-1)?.push(toExpr(operand))
    if (operators[index] === 'OR') groups.push([])
  })
  const chain = (items: Expr[], kind: 'and' | 'or'): Expr =>
    items.reduce((left, right) => ({ kind, left, right }))
  return chain(
    groups.map((group) => chain(group, 'and')),
    'or',
  )
}

function toFunction(node: Node): Expr {
  const name = asString(asRecord(asArray(asRecord(node.name)?.name)[0])?.value)?.toUpperCase()
  if (!name) throw new QueryError('Could not read a function name.')
  if (node.over) throw new QueryError('Window functions are not supported yet.')
  const args = asArray(asRecord(node.args)?.value).map(toExpr)
  if (name === 'NOT') {
    const [operand] = args
    if (!operand) throw new QueryError('NOT needs a condition after it.')
    return { kind: 'not', operand }
  }
  return { kind: 'function', name, args }
}

function toAggregate(node: Node): Expr {
  const name = asString(node.name)?.toUpperCase() ?? ''
  if (!AGGREGATES.has(name)) throw new QueryError(`The ${name} aggregate is not supported yet.`)
  if (node.over) throw new QueryError('Window functions are not supported yet.')
  const args = asRecord(node.args)
  const argNode = asRecord(args?.expr)
  const distinct = asString(args?.distinct)?.toUpperCase() === 'DISTINCT'
  if (argNode?.type === 'star' || (argNode?.type === 'column_ref' && argNode.column === '*')) {
    if (name !== 'COUNT') throw new QueryError(`${name}(*) is not valid. Only COUNT(*) takes *.`)
    return { kind: 'aggregate', name: 'COUNT', arg: null, distinct: false }
  }
  return { kind: 'aggregate', name: name as AggregateName, arg: toExpr(argNode), distinct }
}
