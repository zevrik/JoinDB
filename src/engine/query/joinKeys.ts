import type { Value } from '../data/types'
import { conjuncts, sourcesRead, type AccessPlan } from './accessPaths'
import type { BoundExpr, BoundQuery } from './bindQuery'
import { isNumericText } from './sqlValues'
import type { JoinAlgorithm } from './types'

/**
 * A join key as hash and merge joins see it. Values SQL's `=` calls equal always get the same key:
 * numbers, booleans and numeric text become numbers, other text stays text. Different keys never
 * compare equal; equal keys are checked with the real ON condition, so '1.0' and '1' still differ.
 */
export type JoinKey = number | string

/** The equality a hash or merge join pairs on: `inner` reads only the joined table. */
export type EquiJoin = { inner: BoundExpr; outer: BoundExpr }

/** How one join of a query runs. Level 0, the first table, has no join. */
export type JoinStrategy = { algorithm: JoinAlgorithm; key: EquiJoin | null }

export function joinKey(value: Value): JoinKey | null {
  if (value === null) return null
  if (typeof value === 'boolean') return value ? 1 : 0
  if (typeof value === 'number') return value === 0 ? 0 : value
  return isNumericText(value) ? Number(value) : value
}

/** Order for merge joins: numbers, then text. Null keys never match and go last. */
export function compareJoinKeys(a: JoinKey | null, b: JoinKey | null): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1
  if (typeof a !== typeof b) return typeof a === 'number' ? -1 : 1
  return a < b ? -1 : a > b ? 1 : 0
}

/**
 * The first `inner = outer` condition in a join's ON where one side reads only the joined table
 * and the other reads only tables joined before it. Null when there is none.
 */
export function findEquiJoin(on: BoundExpr | null, level: number): EquiJoin | null {
  for (const part of conjuncts(on)) {
    if (part.kind !== 'compare' || part.op !== '=') continue
    const sides = [part.left, part.right]
    const reads = sides.map(sourcesRead)
    const isInner = (index: number) => {
      const read = reads[index]
      return read !== undefined && read.size === 1 && read.has(level)
    }
    const isOuter = (index: number) => {
      const read = reads[index]
      return read !== undefined && read.size > 0 && [...read].every((source) => source < level)
    }
    const [left, right] = sides
    if (!left || !right) continue
    if (isInner(0) && isOuter(1)) return { inner: left, outer: right }
    if (isInner(1) && isOuter(0)) return { inner: right, outer: left }
  }
  return null
}

/**
 * The algorithm each join runs with. A join with no equality to pair on, or one read through an
 * index lookup, stays a nested loop whatever was asked for.
 */
export function planJoins(
  query: BoundQuery,
  access: AccessPlan,
  algorithm: JoinAlgorithm,
): JoinStrategy[] {
  return query.sources.map((_, level): JoinStrategy => {
    const nested: JoinStrategy = { algorithm: 'nested', key: null }
    if (level === 0 || algorithm === 'nested' || access.paths[level]?.kind === 'lookup')
      return nested
    const key = findEquiJoin(access.on[level] ?? null, level)
    return key ? { algorithm, key } : nested
  })
}
