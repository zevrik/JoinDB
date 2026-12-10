import type { Value } from '../data/types'
import type { Fd } from './types'

/** Rows by column name. NULLs count as equal to each other here, as GROUP BY treats them. */
export type TableRows = { columns: readonly string[]; rows: readonly (readonly Value[])[] }

export type FdCheck =
  | { holds: true }
  /** Two rows that agree on the left side but not on the right: proof the dependency fails. */
  | { holds: false; rows: [number, number] }

function indexesOf(table: TableRows, names: readonly string[]): number[] {
  return names.map((name) => {
    const index = table.columns.indexOf(name)
    if (index === -1) throw new Error(`No column ${name} in the rows.`)
    return index
  })
}

const keyOf = (row: readonly Value[], indexes: readonly number[]) =>
  JSON.stringify(indexes.map((index) => row[index] ?? null))

/** Whether the dependency holds in these rows, with a counterexample when it does not. */
export function checkFd(fd: Fd, table: TableRows): FdCheck {
  const lhs = indexesOf(table, fd.lhs)
  const rhs = indexesOf(table, fd.rhs)
  const firstSeen = new Map<string, { rhs: string; row: number }>()
  for (const [row, values] of table.rows.entries()) {
    const left = keyOf(values, lhs)
    const right = keyOf(values, rhs)
    const earlier = firstSeen.get(left)
    if (!earlier) firstSeen.set(left, { rhs: right, row })
    else if (earlier.rhs !== right) return { holds: false, rows: [earlier.row, row] }
  }
  return { holds: true }
}

/**
 * Dependencies the rows support, with one or two columns on the left. Only left sides that repeat
 * count: a column with no repeats determines everything in any sample, which proves nothing.
 * Each suggestion is minimal: none follows from a smaller left side already found.
 */
export function suggestFds(table: TableRows, maxLhs = 2): Fd[] {
  const columns = table.columns
  const lhsSets: string[][] = columns.map((name) => [name])
  if (maxLhs >= 2) {
    columns.forEach((first, index) => {
      for (const second of columns.slice(index + 1)) lhsSets.push([first, second])
    })
  }

  const found: Fd[] = []
  for (const lhs of lhsSets) {
    const keys = table.rows.map((row) => keyOf(row, indexesOf(table, lhs)))
    if (new Set(keys).size === keys.length) continue
    const rhs = columns.filter(
      (target) =>
        !lhs.includes(target) &&
        !found.some(
          (fd) => fd.rhs.includes(target) && fd.lhs.every((name) => lhs.includes(name)),
        ) &&
        checkFd({ lhs, rhs: [target] }, table).holds,
    )
    if (rhs.length > 0) found.push({ lhs, rhs })
  }
  return found
}

/** The rows of a table that keeps only these columns: duplicates removed, first-seen order. */
export function projectRows(table: TableRows, columns: readonly string[]): TableRows {
  const indexes = indexesOf(table, columns)
  const seen = new Set<string>()
  const rows: Value[][] = []
  for (const row of table.rows) {
    const key = keyOf(row, indexes)
    if (seen.has(key)) continue
    seen.add(key)
    rows.push(indexes.map((index) => row[index] ?? null))
  }
  return { columns, rows }
}

/** Joins tables on every column they share, as NATURAL JOIN does (NULL here matches NULL). */
export function naturalJoin(tables: readonly TableRows[]): TableRows {
  const [first, ...rest] = tables
  if (!first) return { columns: [], rows: [] }
  return rest.reduce<TableRows>((left, right) => {
    const shared = left.columns.filter((name) => right.columns.includes(name))
    const extra = right.columns.filter((name) => !shared.includes(name))
    const leftIndexes = indexesOf(left, shared)
    const rightIndexes = indexesOf(right, shared)
    const extraIndexes = indexesOf(right, extra)
    const byKey = new Map<string, (readonly Value[])[]>()
    for (const row of right.rows) {
      const key = keyOf(row, rightIndexes)
      byKey.set(key, [...(byKey.get(key) ?? []), row])
    }
    const rows = left.rows.flatMap((row) =>
      (byKey.get(keyOf(row, leftIndexes)) ?? []).map((match) => [
        ...row,
        ...extraIndexes.map((index) => match[index] ?? null),
      ]),
    )
    return { columns: [...left.columns, ...extra], rows }
  }, first)
}

export type JoinBack = {
  /** True when joining the split tables gives back exactly the original rows. */
  lossless: boolean
  /** Rows the join invents that were never in the table. */
  extraRows: number
  originalRows: number
}

/**
 * Splits the rows into the given tables, joins them back, and compares with the original: the
 * proof on real data that a decomposition loses nothing.
 */
export function joinBack(table: TableRows, relations: readonly (readonly string[])[]): JoinBack {
  const original = projectRows(table, table.columns)
  const joined = naturalJoin(relations.map((columns) => projectRows(table, columns)))
  const reordered = projectRows(joined, table.columns)
  const want = new Set(original.rows.map((row) => JSON.stringify(row)))
  const got = new Set(reordered.rows.map((row) => JSON.stringify(row)))
  const extraRows = [...got].filter((row) => !want.has(row)).length
  const missing = [...want].some((row) => !got.has(row))
  return { lossless: extraRows === 0 && !missing, extraRows, originalRows: original.rows.length }
}
