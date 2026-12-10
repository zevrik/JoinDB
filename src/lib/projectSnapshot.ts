import { clampRowCount } from '../engine/data/defaults'
import { emptyRecord } from '../engine/data/ownEntry'
import {
  FAKE_PRESET_IDS,
  MAX_SEED,
  type DataConfig,
  type GeneratorSpec,
  type Skew,
} from '../engine/data/types'
import type { IndexDef } from '../engine/index/types'
import type { JoinAlgorithm } from '../engine/query/types'
import type { Column, ForeignKeyRef, Schema, Table } from '../engine/schema/types'

/**
 * Everything a saved project or a share link holds: the schema, the generator settings with the
 * seed, the indexes and the queries. Never rows: the seed regenerates the same rows anywhere.
 */
export type ProjectSnapshot = {
  version: typeof SNAPSHOT_VERSION
  name: string
  schema: Schema
  /** Where each table card sits on the Schema canvas, by table id. */
  positions: Record<string, { x: number; y: number }>
  data: DataConfig
  indexes: IndexDef[]
  queries: {
    /** Null keeps the tab's own suggestion. */
    theater: string | null
    joinAlgorithm: JoinAlgorithm
    compare: string[] | null
    optimizer: string | null
  }
}

export const SNAPSHOT_VERSION = 1
export const DEFAULT_PROJECT_NAME = 'Untitled project'

/** Limits well above real use, so a hostile snapshot cannot make the app do unbounded work. */
export const SNAPSHOT_LIMITS = {
  /** Characters of JSON, checked before parsing. */
  json: 500_000,
  name: 100,
  tables: 64,
  columns: 128,
  identifier: 128,
  dataType: 64,
  defaultValue: 256,
  sql: 20_000,
  compareQueries: 5,
  pickValues: 500,
  pickValue: 200,
  indexes: 256,
} as const

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const SKEWS: readonly Skew[] = ['even', 'realistic']
const JOIN_ALGORITHMS: readonly JoinAlgorithm[] = ['nested', 'hash', 'merge']
const COORDINATE_LIMIT = 1_000_000
const NUMBER_LIMIT = 1e15

export type SnapshotResult =
  { ok: true; snapshot: ProjectSnapshot } | { ok: false; message: string }

class SnapshotError extends Error {}

/** Serialises a snapshot for storage. */
export function encodeSnapshot(snapshot: ProjectSnapshot): string {
  return JSON.stringify(snapshot)
}

/**
 * Reads a stored snapshot. The text comes from Firestore and may have been written by anyone who
 * shared a link, so it is parsed as JSON and rebuilt field by field: unknown keys are dropped and
 * every value is checked. Nothing in it is ever evaluated.
 */
export function decodeSnapshot(text: unknown): SnapshotResult {
  if (typeof text !== 'string') return failed('The project data is missing.')
  if (text.length > SNAPSHOT_LIMITS.json) return failed('The project is too large to open.')
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return failed('The project data is not valid JSON.')
  }
  return parseSnapshot(json)
}

/** Checks an already parsed value and builds a clean snapshot from it. */
export function parseSnapshot(value: unknown): SnapshotResult {
  try {
    return { ok: true, snapshot: readSnapshot(value) }
  } catch (error) {
    if (error instanceof SnapshotError) return failed(error.message)
    throw error
  }
}

function failed(reason: string): SnapshotResult {
  return { ok: false, message: reason }
}

function fail(path: string, problem: string): never {
  throw new SnapshotError(`The project data is damaged: ${path} ${problem}.`)
}

function readSnapshot(value: unknown): ProjectSnapshot {
  const root = object(value, 'the project')
  if (root.version !== SNAPSHOT_VERSION) {
    throw new SnapshotError(
      typeof root.version === 'number' && root.version > SNAPSHOT_VERSION
        ? 'This project was saved by a newer version of JoinDB. Reload the page to update.'
        : 'The project data is damaged: its version is not supported.',
    )
  }
  const schema = readSchema(root.schema)
  const tableIds = new Set(schema.tables.map((table) => table.id))
  const columns = new Map<string, Column>()
  for (const table of schema.tables) {
    for (const column of table.columns) columns.set(column.id, column)
  }
  return {
    version: SNAPSHOT_VERSION,
    name: readName(root.name),
    schema,
    positions: readPositions(root.positions, tableIds),
    data: readData(root.data, tableIds, columns),
    indexes: readIndexes(root.indexes, schema),
    queries: readQueries(root.queries),
  }
}

/** A trimmed name, or the default when it is blank. */
export function readName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim().slice(0, SNAPSHOT_LIMITS.name) : ''
  return name || DEFAULT_PROJECT_NAME
}

function readSchema(value: unknown): Schema {
  const root = object(value, 'the schema')
  const tables = array(root.tables, 'the table list', SNAPSHOT_LIMITS.tables)
  const ids = new Set<string>()
  const unique = (id: string, path: string) => {
    if (ids.has(id)) fail(path, 'repeats an id')
    ids.add(id)
    return id
  }
  return {
    tables: tables.map((entry, index): Table => {
      const path = `table ${index + 1}`
      const table = object(entry, path)
      const columns = array(table.columns, `${path}'s columns`, SNAPSHOT_LIMITS.columns)
      return {
        id: unique(id(table.id, path), path),
        name: text(table.name, `${path}'s name`, SNAPSHOT_LIMITS.identifier),
        columns: columns.map((item, position): Column => {
          const at = `${path}, column ${position + 1}`
          const column = object(item, at)
          return {
            id: unique(id(column.id, at), at),
            name: text(column.name, `${at}'s name`, SNAPSHOT_LIMITS.identifier),
            dataType: text(column.dataType, `${at}'s type`, SNAPSHOT_LIMITS.dataType),
            primaryKey: boolean(column.primaryKey, `${at}'s primary key flag`),
            unique: boolean(column.unique, `${at}'s unique flag`),
            notNull: boolean(column.notNull, `${at}'s NOT NULL flag`),
            defaultValue: nullable(column.defaultValue, (v) =>
              text(v, `${at}'s default`, SNAPSHOT_LIMITS.defaultValue),
            ),
            references: nullable(column.references, (v) => readReference(v, at)),
          }
        }),
      }
    }),
  }
}

function readReference(value: unknown, path: string): ForeignKeyRef {
  const reference = object(value, `${path}'s foreign key`)
  return {
    table: text(reference.table, `${path}'s foreign key table`, SNAPSHOT_LIMITS.identifier),
    column: text(reference.column, `${path}'s foreign key column`, SNAPSHOT_LIMITS.identifier),
  }
}

function readPositions(
  value: unknown,
  tableIds: ReadonlySet<string>,
): Record<string, { x: number; y: number }> {
  const positions = emptyRecord<{ x: number; y: number }>()
  if (value === undefined || value === null) return positions
  for (const [tableId, entry] of Object.entries(object(value, 'the card positions'))) {
    // Positions of tables that no longer exist are harmless: drop them.
    if (!tableIds.has(tableId)) continue
    const point = object(entry, 'a card position')
    positions[tableId] = {
      x: number(point.x, 'a card position', -COORDINATE_LIMIT, COORDINATE_LIMIT),
      y: number(point.y, 'a card position', -COORDINATE_LIMIT, COORDINATE_LIMIT),
    }
  }
  return positions
}

function readData(
  value: unknown,
  tableIds: ReadonlySet<string>,
  columns: ReadonlyMap<string, Column>,
): DataConfig {
  const data = object(value, 'the data settings')
  const seed = number(data.seed, 'the seed', 0, MAX_SEED)
  if (!Number.isInteger(seed)) fail('the seed', 'is not a whole number')

  const rowCounts = emptyRecord<number>()
  for (const [tableId, count] of Object.entries(object(data.rowCounts, 'the row counts'))) {
    if (tableIds.has(tableId)) rowCounts[tableId] = clampRowCount(number(count, 'a row count'))
  }

  const generators = emptyRecord<GeneratorSpec>()
  for (const [columnId, spec] of Object.entries(object(data.generators, 'the generators'))) {
    if (columns.has(columnId)) generators[columnId] = readGenerator(spec, `generator ${columnId}`)
  }
  return { seed, rowCounts, generators }
}

function readGenerator(value: unknown, path: string): GeneratorSpec {
  const spec = object(value, path)
  const skew = () => oneOf(spec.skew, SKEWS, `${path}'s skew`)
  switch (spec.kind) {
    case 'sequence':
      return { kind: 'sequence', start: number(spec.start, `${path}'s start`) }
    case 'number': {
      const decimals = number(spec.decimals, `${path}'s decimals`, 0, 6)
      if (!Number.isInteger(decimals)) fail(`${path}'s decimals`, 'is not a whole number')
      return {
        kind: 'number',
        min: number(spec.min, `${path}'s minimum`),
        max: number(spec.max, `${path}'s maximum`),
        decimals,
        skew: skew(),
      }
    }
    case 'date':
      return {
        kind: 'date',
        from: day(spec.from, `${path}'s start`),
        to: day(spec.to, `${path}'s end`),
      }
    case 'pick':
      return {
        kind: 'pick',
        values: array(spec.values, `${path}'s values`, SNAPSHOT_LIMITS.pickValues).map((item) =>
          text(item, `${path}'s values`, SNAPSHOT_LIMITS.pickValue),
        ),
        skew: skew(),
      }
    case 'boolean':
      return { kind: 'boolean' }
    case 'uuid':
      return { kind: 'uuid' }
    case 'fake':
      return { kind: 'fake', preset: oneOf(spec.preset, FAKE_PRESET_IDS, `${path}'s preset`) }
    case 'foreignKey':
      return { kind: 'foreignKey', skew: skew() }
    default:
      return fail(path, 'has an unknown kind')
  }
}

function readIndexes(value: unknown, schema: Schema): IndexDef[] {
  const indexes: IndexDef[] = []
  for (const entry of array(value ?? [], 'the indexes', SNAPSHOT_LIMITS.indexes)) {
    const index = object(entry, 'an index')
    const tableId = id(index.tableId, 'an index')
    const columnId = id(index.columnId, 'an index')
    const table = schema.tables.find((candidate) => candidate.id === tableId)
    // An index on a column that is gone is dropped, as the Index Lab does after a schema edit.
    if (!table?.columns.some((column) => column.id === columnId)) continue
    if (indexes.some((other) => other.tableId === tableId && other.columnId === columnId)) continue
    indexes.push({ tableId, columnId })
  }
  return indexes
}

function readQueries(value: unknown): ProjectSnapshot['queries'] {
  const queries = object(value ?? {}, 'the queries')
  const sql = (item: unknown, path: string) =>
    nullable(item, (v) => text(v, path, SNAPSHOT_LIMITS.sql))
  return {
    theater: sql(queries.theater, 'the Queries tab SQL'),
    joinAlgorithm:
      queries.joinAlgorithm === undefined
        ? 'nested'
        : oneOf(queries.joinAlgorithm, JOIN_ALGORITHMS, 'the join algorithm'),
    compare: nullable(queries.compare, (v) => {
      const list = array(v, 'the Compare queries', SNAPSHOT_LIMITS.compareQueries)
      return list.map((item) => text(item, 'a Compare query', SNAPSHOT_LIMITS.sql))
    }),
    optimizer: sql(queries.optimizer, 'the Optimize tab SQL'),
  }
}

function object(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(path, 'is not an object')
  }
  return value as Record<string, unknown>
}

function array(value: unknown, path: string, max: number): unknown[] {
  if (!Array.isArray(value)) fail(path, 'is not a list')
  if (value.length > max) fail(path, `has more than ${max} entries`)
  return value
}

function text(value: unknown, path: string, max: number): string {
  if (typeof value !== 'string') fail(path, 'is not text')
  if (value.length > max) fail(path, `is longer than ${max} characters`)
  return value
}

/** Ids become record keys all over the app, so names Object.prototype owns are refused too. */
const RESERVED_IDS = new Set(['__proto__', 'constructor', 'prototype'])

function id(value: unknown, path: string): string {
  if (typeof value !== 'string' || !ID_PATTERN.test(value) || RESERVED_IDS.has(value)) {
    fail(path, 'has an invalid id')
  }
  return value
}

function boolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') fail(path, 'is not true or false')
  return value
}

function number(value: unknown, path: string, min = -NUMBER_LIMIT, max = NUMBER_LIMIT): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(path, 'is not a number')
  if (value < min || value > max) fail(path, 'is out of range')
  return value
}

function day(value: unknown, path: string): string {
  const date = text(value, path, 10)
  if (!DATE_PATTERN.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
    fail(path, 'is not a date')
  }
  return date
}

function oneOf<T extends string>(value: unknown, options: readonly T[], path: string): T {
  const found = options.find((option) => option === value)
  if (found === undefined) fail(path, 'is not one of the allowed values')
  return found
}

function nullable<T>(value: unknown, read: (value: unknown) => T): T | null {
  return value === null || value === undefined ? null : read(value)
}
