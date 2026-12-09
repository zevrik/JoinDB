import initSqlJs, { type SqlValue } from 'sql.js'
import { describe, expect, it } from 'vitest'
import { sequentialIds } from '../../test/ids'
import { EXAMPLE_SCHEMA_SQL } from '../schema/exampleSchema'
import { generateSchemaSql } from '../schema/generateSchemaSql'
import { parseSchemaSql } from '../schema/parseSchemaSql'
import type { Column, Schema, Table } from '../schema/types'
import { generateDataset } from './generateDataset'
import type { DataConfig, GeneratorSpec, TableData, Value } from './types'
import { validateDataset } from './validateDataset'

function parse(sql: string): Schema {
  const result = parseSchemaSql(sql, sequentialIds())
  if (!result.ok) throw new Error(result.error.message)
  return result.schema
}

function tableNamed(schema: Schema, name: string): Table {
  const table = schema.tables.find((candidate) => candidate.name === name)
  if (!table) throw new Error(`no table ${name}`)
  return table
}

function columnNamed(schema: Schema, tableName: string, name: string): Column {
  const column = tableNamed(schema, tableName).columns.find((candidate) => candidate.name === name)
  if (!column) throw new Error(`no column ${tableName}.${name}`)
  return column
}

/** Builds a config from table and column names instead of ids. */
function configFor(
  schema: Schema,
  options: {
    seed?: number
    rows?: Record<string, number>
    generators?: Record<string, GeneratorSpec>
  } = {},
): DataConfig {
  const rowCounts: Record<string, number> = {}
  for (const [name, count] of Object.entries(options.rows ?? {})) {
    rowCounts[tableNamed(schema, name).id] = count
  }
  const generators: Record<string, GeneratorSpec> = {}
  for (const [path, spec] of Object.entries(options.generators ?? {})) {
    const [tableName = '', columnName = ''] = path.split('.')
    generators[columnNamed(schema, tableName, columnName).id] = spec
  }
  return { seed: options.seed ?? 7, rowCounts, generators }
}

function values(schema: Schema, data: readonly TableData[], path: string): Value[] {
  const [tableName = '', columnName = ''] = path.split('.')
  const column = columnNamed(schema, tableName, columnName)
  const table = data.find((candidate) => candidate.name === tableName)
  return table?.columns[column.id] ?? []
}

const example = parse(EXAMPLE_SCHEMA_SQL)

describe('generateDataset', () => {
  it('gives identical rows for the same seed and different rows for another seed', () => {
    const first = generateDataset(example, configFor(example, { seed: 42 }))
    const again = generateDataset(example, configFor(example, { seed: 42 }))
    const other = generateDataset(example, configFor(example, { seed: 43 }))

    expect(again).toEqual(first)
    expect(values(example, other.dataset.tables, 'customers.email')).not.toEqual(
      values(example, first.dataset.tables, 'customers.email'),
    )
  })

  it('fills parents before children', () => {
    const { dataset } = generateDataset(example, configFor(example))
    expect(dataset.tables.map((table) => table.name)).toEqual([
      'customers',
      'products',
      'orders',
      'order_items',
      'reviews',
    ])
  })

  it('produces a valid dataset for the example schema', () => {
    const { dataset, issues } = generateDataset(example, configFor(example))
    expect(issues).toEqual([])
    expect(validateDataset(example, dataset)).toEqual([])
    expect(dataset.tables.find((t) => t.name === 'customers')?.rowCount).toBe(1000)
  })

  it('keeps every other column unchanged when one column changes', () => {
    const before = generateDataset(example, configFor(example))
    const after = generateDataset(
      example,
      configFor(example, {
        generators: { 'orders.status': { kind: 'pick', values: ['new'], skew: 'even' } },
      }),
    )
    expect(values(example, after.dataset.tables, 'orders.status')).toEqual(
      Array.from({ length: 1000 }, () => 'new'),
    )
    expect(values(example, after.dataset.tables, 'orders.placed_at')).toEqual(
      values(example, before.dataset.tables, 'orders.placed_at'),
    )
    expect(values(example, after.dataset.tables, 'customers.email')).toEqual(
      values(example, before.dataset.tables, 'customers.email'),
    )
  })

  it('keeps the first rows when the row count grows', () => {
    const small = generateDataset(example, configFor(example, { rows: { orders: 100 } }))
    const big = generateDataset(example, configFor(example, { rows: { orders: 500 } }))
    expect(values(example, big.dataset.tables, 'orders.status').slice(0, 100)).toEqual(
      values(example, small.dataset.tables, 'orders.status'),
    )
  })

  it('re-draws or drops rows whose composite key would repeat', () => {
    // 10 orders x 10 products allow only 100 distinct (order_id, product_id) pairs.
    const { dataset, issues } = generateDataset(
      example,
      configFor(example, { rows: { orders: 10, products: 10, order_items: 1000 } }),
    )
    const items = dataset.tables.find((table) => table.name === 'order_items')
    expect(items?.requestedRowCount).toBe(1000)
    expect(items?.rowCount).toBe(100)
    expect(issues).toEqual([
      expect.objectContaining({
        severity: 'warning',
        message:
          'Made 100 of 1,000 rows: order_items ran out of unique (order_id, product_id) combinations.',
      }),
    ])
    expect(validateDataset(example, dataset)).toEqual([])
  })

  it('caps a unique foreign key at the parent row count', () => {
    const schema = parse(`
      CREATE TABLE users (id INTEGER PRIMARY KEY);
      CREATE TABLE profiles (id INTEGER PRIMARY KEY, user_id INTEGER UNIQUE NOT NULL REFERENCES users (id));
    `)
    const { dataset, issues } = generateDataset(
      schema,
      configFor(schema, { rows: { users: 10, profiles: 50 } }),
    )
    expect(dataset.tables.find((table) => table.name === 'profiles')?.rowCount).toBe(10)
    expect(issues[0]?.message).toBe(
      'Made 10 of 50 rows: profiles.user_id is unique and users has only 10 rows.',
    )
    expect(validateDataset(schema, dataset)).toEqual([])
  })

  it('fills a self-referencing foreign key from the same table', () => {
    const schema = parse(`
      CREATE TABLE employees (id INTEGER PRIMARY KEY, manager_id INTEGER REFERENCES employees (id));
    `)
    const { dataset, issues } = generateDataset(
      schema,
      configFor(schema, { rows: { employees: 50 } }),
    )
    expect(issues).toEqual([])
    expect(validateDataset(schema, dataset)).toEqual([])
  })

  it('reports foreign keys it cannot fill because the tables form a loop', () => {
    const schema = parse(`
      CREATE TABLE a (id INTEGER PRIMARY KEY, b_id INTEGER NOT NULL REFERENCES b (id));
      CREATE TABLE b (id INTEGER PRIMARY KEY, a_id INTEGER REFERENCES a (id));
    `)
    const { issues } = generateDataset(schema, configFor(schema))
    expect(issues).toEqual([
      expect.objectContaining({
        severity: 'error',
        message: 'a.b_id is left empty: b is filled later (the foreign keys form a loop).',
      }),
    ])
  })

  it('concentrates rows on a few parents with realistic skew', () => {
    const topShare = (spec: GeneratorSpec) => {
      const { dataset } = generateDataset(
        example,
        configFor(example, {
          rows: { customers: 1000, orders: 20_000 },
          generators: { 'orders.customer_id': spec },
        }),
      )
      const counts = new Map<Value, number>()
      for (const id of values(example, dataset.tables, 'orders.customer_id')) {
        counts.set(id, (counts.get(id) ?? 0) + 1)
      }
      // Share of orders placed by the most active 1% of customers.
      const sorted = [...counts.values()].sort((a, b) => b - a)
      return sorted.slice(0, 10).reduce((sum, n) => sum + n, 0) / 20_000
    }
    expect(topShare({ kind: 'foreignKey', skew: 'even' })).toBeLessThan(0.03)
    expect(topShare({ kind: 'foreignKey', skew: 'realistic' })).toBeGreaterThan(0.15)
  })

  it('reports a unique column whose range is too small', () => {
    const schema = parse('CREATE TABLE t (code INTEGER UNIQUE);')
    const { dataset, issues } = generateDataset(
      schema,
      configFor(schema, {
        rows: { t: 100 },
        generators: { 't.code': { kind: 'number', min: 1, max: 5, decimals: 0, skew: 'even' } },
      }),
    )
    expect(issues[0]?.message).toMatch(/^t\.code: It must be unique, but the range 1–5 has only 5/)
    expect(validateDataset(schema, dataset)[0]?.message).toMatch(/repeated values/)
  })

  it('keeps unique faker columns unique at scale', () => {
    const { dataset } = generateDataset(
      example,
      configFor(example, { rows: { customers: 20_000 } }),
    )
    const emails = values(example, dataset.tables, 'customers.email')
    expect(new Set(emails).size).toBe(20_000)
    expect(
      emails.every((email) => typeof email === 'string' && /^[^@\s]+@[^@\s]+$/.test(email)),
    ).toBe(true)
  })

  it('generates 10,000 rows per table as a valid dataset in under a second (roadmap "Done when")', () => {
    const rows = {
      customers: 10_000,
      products: 10_000,
      orders: 10_000,
      order_items: 10_000,
      reviews: 10_000,
    }
    const started = performance.now()
    const { dataset, issues } = generateDataset(example, configFor(example, { rows }))
    const elapsed = performance.now() - started

    expect(issues).toEqual([])
    expect(validateDataset(example, dataset)).toEqual([])
    expect(dataset.tables.every((table) => table.rowCount === 10_000)).toBe(true)
    // The real bar is 1 s in the browser; this leaves headroom for slow CI machines.
    expect(elapsed).toBeLessThan(2000)
  })
})

describe('generateDataset with untrusted settings', () => {
  // Settings will arrive from share links: ids and names must never reach built-in properties.
  const column = (id: string, name: string, extra: Partial<Column> = {}): Column => ({
    id,
    name,
    dataType: 'INTEGER',
    primaryKey: false,
    unique: false,
    notNull: false,
    defaultValue: null,
    references: null,
    ...extra,
  })

  it('treats ids that match built-in object properties as plain ids', () => {
    const schema: Schema = {
      tables: [
        {
          id: 'toString',
          name: 'parent',
          columns: [column('constructor', 'id', { primaryKey: true })],
        },
        {
          id: '__proto__',
          name: 'child',
          columns: [
            column('hasOwnProperty', 'parent_id', {
              primaryKey: true,
              references: { table: 'parent', column: 'id' },
            }),
            column('__proto__', 'note'),
            column('valueOf', 'other_id', {
              primaryKey: true,
              references: { table: 'parent', column: 'id' },
            }),
          ],
        },
      ],
    }
    const config: DataConfig = { seed: 1, rowCounts: {}, generators: {} }
    const { dataset, issues } = generateDataset(schema, config)
    expect(issues.filter((issue) => issue.severity === 'error')).toEqual([])
    expect(validateDataset(schema, dataset)).toEqual([])
    expect(dataset.tables.map((table) => table.rowCount)).toEqual([1000, 1000])
  })

  it('reports an unknown faker preset instead of calling whatever the name points at', () => {
    const schema = parse('CREATE TABLE t (label TEXT);')
    const generators = {
      't.label': { kind: 'fake', preset: 'toString' } as unknown as GeneratorSpec,
    }
    const { dataset, issues } = generateDataset(
      schema,
      configFor(schema, { rows: { t: 3 }, generators }),
    )
    const labels = values(schema, dataset.tables, 't.label')
    expect(labels.length).toBeGreaterThan(0)
    expect(labels.every((label) => label === null)).toBe(true)
    expect(issues[0]?.message).toMatch(/unknown fake data preset "toString"/)
  })
})

describe('generateDataset cross-checked against SQLite', () => {
  it('inserts every generated row into SQLite with foreign keys enforced', async () => {
    const SQL = await initSqlJs()
    const db = new SQL.Database()
    db.run('PRAGMA foreign_keys = ON;')
    db.run(generateSchemaSql(example))

    const { dataset } = generateDataset(
      example,
      configFor(example, { rows: { order_items: 3000 } }),
    )
    for (const data of dataset.tables) {
      const table = tableNamed(example, data.name)
      const names = table.columns.map((column) => column.name).join(', ')
      const marks = table.columns.map(() => '?').join(', ')
      const insert = db.prepare(`INSERT INTO ${data.name} (${names}) VALUES (${marks})`)
      for (let row = 0; row < data.rowCount; row += 1) {
        insert.run(table.columns.map((column) => toSql(data.columns[column.id]?.[row] ?? null)))
      }
      insert.free()

      const counted = db.exec(`SELECT COUNT(*) FROM ${data.name}`)[0]?.values[0]?.[0]
      expect(counted).toBe(data.rowCount)
    }
    expect(db.exec('PRAGMA foreign_key_check')).toEqual([])
    db.close()
  })
})

function toSql(value: Value): SqlValue {
  if (typeof value === 'boolean') return value ? 1 : 0
  return value
}
