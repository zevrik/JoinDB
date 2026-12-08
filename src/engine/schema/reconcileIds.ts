import { sameIdentifier } from './identifiers'
import type { Column, Schema, Table } from './types'

/**
 * Gives a freshly parsed schema the ids of the tables and columns it shares with the previous
 * schema, so cards keep their position and open editors survive a re-parse.
 *
 * Matching is by name first. An unmatched item at the same position as an unmatched old item is
 * treated as a rename (e.g. typing `user` into `users` one key at a time).
 */
export function reconcileIds(previous: Schema, next: Schema): Schema {
  const tables = matchById(previous.tables, next.tables, (oldTable, newTable) => ({
    ...newTable,
    id: oldTable.id,
    columns: matchById(oldTable.columns, newTable.columns, (oldColumn, newColumn) => ({
      ...newColumn,
      id: oldColumn.id,
    })),
  }))
  return { tables }
}

function matchById<T extends Table | Column>(
  previous: readonly T[],
  next: readonly T[],
  merge: (oldItem: T, newItem: T) => T,
): T[] {
  const used = new Set<string>()
  const result: (T | null)[] = next.map((item) => {
    const match = previous.find((old) => !used.has(old.id) && sameIdentifier(old.name, item.name))
    if (!match) return null
    used.add(match.id)
    return merge(match, item)
  })

  return next.map((item, index) => {
    const matched = result[index]
    if (matched) return matched
    const old = previous[index]
    if (old && !used.has(old.id) && !next.some((n) => sameIdentifier(n.name, old.name))) {
      used.add(old.id)
      return merge(old, item)
    }
    return item
  })
}
