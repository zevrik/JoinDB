import { describe, expect, it } from 'vitest'
import { EXAMPLE_SCHEMA_SQL } from '../engine/schema/exampleSchema'
import { parseSchemaSql } from '../engine/schema/parseSchemaSql'
import { sequentialIds } from '../test/ids'
import {
  decodeSnapshot,
  encodeSnapshot,
  parseSnapshot,
  SNAPSHOT_LIMITS,
  type ProjectSnapshot,
} from './projectSnapshot'

const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
if (!parsed.ok) throw new Error(parsed.error.message)
const schema = parsed.schema
function table(index: number) {
  const found = schema.tables[index]
  if (!found) throw new Error('The example schema changed')
  return found
}
const customers = table(0)
const orders = table(2)

function example(): ProjectSnapshot {
  return {
    version: 1,
    name: 'Shop',
    schema,
    positions: { [customers.id]: { x: 40, y: 40 } },
    data: {
      seed: 42,
      rowCounts: { [orders.id]: 250 },
      generators: {
        [orders.columns[2]?.id ?? '']: {
          kind: 'pick',
          values: ['paid', 'sent'],
          skew: 'realistic',
        },
      },
    },
    indexes: [{ tableId: orders.id, columnId: orders.columns[1]?.id ?? '' }],
    queries: {
      theater: 'SELECT * FROM orders',
      joinAlgorithm: 'hash',
      compare: ['SELECT 1', 'SELECT 2'],
      optimizer: null,
    },
  }
}

type Path = readonly (string | number)[]

/** Sets a value deep inside parsed JSON; `undefined` removes the key when it is stringified. */
function set(root: unknown, path: Path, value: unknown): void {
  const parent = path
    .slice(0, -1)
    .reduce<unknown>(
      (node, key) =>
        typeof node === 'object' && node !== null ? Reflect.get(node, key) : undefined,
      root,
    )
  const last = path.at(-1)
  if (typeof parent !== 'object' || parent === null || last === undefined) {
    throw new Error(`No such path: ${path.join('.')}`)
  }
  Reflect.set(parent, last, value)
}

/** A copy of the example with some changes, as a hostile or damaged snapshot would arrive. */
function tampered(...changes: [Path, unknown][]): string {
  const json: unknown = JSON.parse(encodeSnapshot(example()))
  for (const [path, value] of changes) set(json, path, value)
  return JSON.stringify(json)
}

const statusColumn = orders.columns[2]?.id ?? ''
const manyTables = Array.from({ length: SNAPSHOT_LIMITS.tables + 1 }, () => schema.tables[0])

describe('project snapshots', () => {
  it('round-trips every setting', () => {
    const decoded = decodeSnapshot(encodeSnapshot(example()))
    expect(decoded).toEqual({ ok: true, snapshot: example() })
  })

  it('drops unknown keys instead of carrying them along', () => {
    const decoded = decodeSnapshot(
      tampered([['extra'], 'x'], [['schema', 'tables', 0, 'columns', 0, 'onClick'], 'alert(1)']),
    )
    if (!decoded.ok) throw new Error(decoded.message)
    expect(decoded.snapshot).not.toHaveProperty('extra')
    expect(decoded.snapshot.schema.tables[0]?.columns[0]).not.toHaveProperty('onClick')
  })

  it('keeps settings only for tables and columns that exist, and clamps row counts', () => {
    const decoded = decodeSnapshot(
      tampered(
        [['data', 'rowCounts', 'ghost'], 10],
        [['data', 'rowCounts', orders.id], 5_000_000_000],
        [['data', 'generators', 'ghost'], { kind: 'boolean' }],
        [['positions', 'ghost'], { x: 1, y: 1 }],
        [['indexes', 1], { tableId: orders.id, columnId: 'ghost' }],
      ),
    )
    if (!decoded.ok) throw new Error(decoded.message)
    const { data, positions, indexes } = decoded.snapshot
    expect(Object.keys(data.rowCounts)).toEqual([orders.id])
    expect(data.rowCounts[orders.id]).toBe(1_000_000)
    expect(Object.keys(data.generators)).toHaveLength(1)
    expect(Object.keys(positions)).toEqual([customers.id])
    expect(indexes).toHaveLength(1)
  })

  it('treats __proto__ in settings as plain data', () => {
    const text = encodeSnapshot(example()).replace(
      '"rowCounts":{',
      '"rowCounts":{"__proto__":{"polluted":true},',
    )
    const decoded = decodeSnapshot(text)
    expect(decoded.ok).toBe(true)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it.each<[string, Path, unknown, RegExp]>([
    ['a newer version', ['version'], 2, /newer version of JoinDB/],
    [
      'a wrong type',
      ['schema', 'tables', 0, 'columns', 0, 'primaryKey'],
      'yes',
      /primary key flag is not true or false/,
    ],
    ['an invalid id', ['schema', 'tables', 0, 'id'], '../x', /invalid id/],
    ['a prototype id', ['schema', 'tables', 0, 'id'], '__proto__', /invalid id/],
    ['a repeated id', ['schema', 'tables', 1, 'id'], customers.id, /repeats an id/],
    ['a bad seed', ['data', 'seed'], -1, /seed is out of range/],
    [
      'an unknown generator',
      ['data', 'generators', statusColumn],
      { kind: 'eval' },
      /unknown kind/,
    ],
    [
      'a bad date',
      ['data', 'generators', statusColumn],
      { kind: 'date', from: '2024-13-45', to: '2025-01-01' },
      /not a date/,
    ],
    ['an unknown algorithm', ['queries', 'joinAlgorithm'], 'magic', /join algorithm/],
    ['too many tables', ['schema', 'tables'], manyTables, /more than 64/],
    [
      'an overlong query',
      ['queries', 'theater'],
      'x'.repeat(SNAPSHOT_LIMITS.sql + 1),
      /longer than/,
    ],
  ])('rejects %s', (_, path, value, message) => {
    const decoded = decodeSnapshot(tampered([path, value]))
    expect(decoded.ok).toBe(false)
    if (!decoded.ok) expect(decoded.message).toMatch(message)
  })

  it('rejects text that is not a snapshot', () => {
    expect(decodeSnapshot(undefined)).toMatchObject({ ok: false })
    expect(decodeSnapshot('{')).toMatchObject({ ok: false, message: /not valid JSON/ })
    expect(decodeSnapshot('[]')).toMatchObject({ ok: false })
    expect(decodeSnapshot(' '.repeat(SNAPSHOT_LIMITS.json + 1))).toMatchObject({
      ok: false,
      message: /too large/,
    })
    expect(parseSnapshot(null)).toMatchObject({ ok: false })
  })

  it('fills in a blank name and older snapshots without queries', () => {
    const decoded = decodeSnapshot(
      tampered([['name'], '   '], [['queries'], undefined], [['indexes'], undefined]),
    )
    if (!decoded.ok) throw new Error(decoded.message)
    expect(decoded.snapshot.name).toBe('Untitled project')
    expect(decoded.snapshot.indexes).toEqual([])
    expect(decoded.snapshot.queries).toEqual({
      theater: null,
      joinAlgorithm: 'nested',
      compare: null,
      optimizer: null,
    })
  })
})
