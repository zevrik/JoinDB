import initSqlJs, { type Database } from 'sql.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { sequentialIds } from '../../test/ids'
import { EXAMPLE_SCHEMA_SQL } from './exampleSchema'
import { generateCreateTable, generateSchemaSql } from './generateSchemaSql'
import { parseSchemaSql } from './parseSchemaSql'
import type { Column, Schema, Table } from './types'

function parse(sql: string): Schema {
  const result = parseSchemaSql(sql, sequentialIds())
  if (!result.ok) throw new Error(result.error.message)
  return result.schema
}

function col(fields: Partial<Column> & { name: string }): Column {
  return {
    id: fields.name,
    dataType: 'INTEGER',
    primaryKey: false,
    unique: false,
    notNull: false,
    defaultValue: null,
    references: null,
    ...fields,
  }
}

function table(name: string, columns: Column[]): Table {
  return { id: name, name, columns }
}

/** Removes ids so two schemas can be compared by content. */
function withoutIds(schema: Schema) {
  return schema.tables.map(({ name, columns }) => ({
    name,
    columns: columns.map(({ id: _id, ...rest }) => rest),
  }))
}

describe('generateCreateTable', () => {
  it('writes one line per column with its constraints', () => {
    const sql = generateCreateTable(
      table('users', [
        col({ name: 'id', primaryKey: true }),
        col({ name: 'email', dataType: 'VARCHAR(255)', notNull: true, unique: true }),
        col({ name: 'status', dataType: 'TEXT', defaultValue: "'active'" }),
        col({ name: 'team_id', references: { table: 'teams', column: 'id' } }),
      ]),
    )
    expect(sql).toBe(
      [
        'CREATE TABLE users (',
        '  id INTEGER PRIMARY KEY,',
        '  email VARCHAR(255) NOT NULL UNIQUE,',
        "  status TEXT DEFAULT 'active',",
        '  team_id INTEGER REFERENCES teams (id)',
        ');',
      ].join('\n'),
    )
  })

  it('writes a composite primary key as a table constraint', () => {
    const sql = generateCreateTable(
      table('pairs', [col({ name: 'a', primaryKey: true }), col({ name: 'b', primaryKey: true })]),
    )
    expect(sql).toContain('  a INTEGER,\n  b INTEGER,\n  PRIMARY KEY (a, b)\n);')
  })

  it('quotes names that need it', () => {
    const sql = generateCreateTable(
      table('Order Items', [col({ name: 'order' }), col({ name: 'say "hi"' })]),
    )
    expect(sql).toContain('CREATE TABLE "Order Items" (')
    expect(sql).toContain('  "order" INTEGER,')
    expect(sql).toContain('  "say ""hi""" INTEGER')
  })
})

describe('generateSchemaSql', () => {
  it('puts referenced tables first and otherwise keeps the order', () => {
    const schema: Schema = {
      tables: [
        table('orders', [
          col({ name: 'customer_id', references: { table: 'customers', column: 'id' } }),
        ]),
        table('notes', [col({ name: 'id' })]),
        table('customers', [col({ name: 'id', primaryKey: true })]),
      ],
    }
    const names = [...generateSchemaSql(schema).matchAll(/CREATE TABLE (\w+)/g)].map((m) => m[1])
    expect(names).toEqual(['notes', 'customers', 'orders'])
  })

  it('does not loop forever on circular or self references', () => {
    const schema: Schema = {
      tables: [
        table('a', [col({ name: 'b_id', references: { table: 'b', column: 'id' } })]),
        table('b', [col({ name: 'a_id', references: { table: 'a', column: 'id' } })]),
        table('tree', [col({ name: 'parent_id', references: { table: 'tree', column: 'id' } })]),
      ],
    }
    expect(generateSchemaSql(schema).match(/CREATE TABLE/g)).toHaveLength(3)
  })

  it('round-trips: parsing the generated SQL gives back the same schema', () => {
    const schema = parse(EXAMPLE_SCHEMA_SQL)
    expect(withoutIds(parse(generateSchemaSql(schema)))).toEqual(withoutIds(schema))
  })

  it('returns an empty string for an empty schema', () => {
    expect(generateSchemaSql({ tables: [] })).toBe('')
  })
})

describe('generated SQL runs in SQLite', () => {
  let db: Database

  beforeAll(async () => {
    const SQL = await initSqlJs()
    db = new SQL.Database()
    db.run('PRAGMA foreign_keys = ON;')
    db.run(generateSchemaSql(parse(EXAMPLE_SCHEMA_SQL)))
  })

  it('creates every table with the same columns', () => {
    const schema = parse(EXAMPLE_SCHEMA_SQL)
    for (const t of schema.tables) {
      const rows = db.exec(`PRAGMA table_info(${t.name});`)[0]?.values ?? []
      expect(rows.map((row) => row[1])).toEqual(t.columns.map((c) => c.name))
    }
  })

  it('creates the same foreign keys', () => {
    const rows = db.exec('PRAGMA foreign_key_list(order_items);')[0]?.values ?? []
    // Columns: id, seq, table, from, to, ...
    const keys = rows
      .map((row) => `${String(row[3])} -> ${String(row[2])}.${String(row[4])}`)
      .sort()
    expect(keys).toEqual(['order_id -> orders.id', 'product_id -> products.id'])
  })

  it('enforces the constraints it declares', () => {
    expect(() => db.run('INSERT INTO orders (id, customer_id) VALUES (1, 999);')).toThrow(
      /FOREIGN KEY/,
    )
    db.run("INSERT INTO customers (id, email, full_name) VALUES (1, 'a@x.io', 'Ada');")
    expect(() =>
      db.run("INSERT INTO customers (id, email, full_name) VALUES (2, 'a@x.io', 'Bob');"),
    ).toThrow(/UNIQUE/)
  })
})
