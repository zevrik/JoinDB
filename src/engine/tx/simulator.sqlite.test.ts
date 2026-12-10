import initSqlJs, { type Database } from 'sql.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { sequentialIds } from '../../test/ids'
import { loadIntoSqlite, normalizeRows, sortRows } from '../../test/sqlite'
import { generateDataset } from '../data/generateDataset'
import type { Dataset } from '../data/types'
import { EXAMPLE_SCHEMA_SQL } from '../schema/exampleSchema'
import { parseSchemaSql } from '../schema/parseSchemaSql'
import type { Schema } from '../schema/types'
import { DEMO_TABLE, TX_DEMOS, demoCommands } from './demos'
import { toTxTables } from './fromDataset'
import { TxSimulator, simulate } from './simulator'
import { ISOLATION_LEVELS, type TxSnapshot, type TxTable } from './types'

let schema: Schema
let dataset: Dataset

beforeAll(() => {
  const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
  if (!parsed.ok) throw new Error(parsed.error.message)
  schema = parsed.schema
  // Exactly the playground's row limit, so both sides hold the same rows.
  const rowCounts = Object.fromEntries(schema.tables.map((table) => [table.id, 20]))
  dataset = generateDataset(schema, { seed: 11, rowCounts, generators: {} }).dataset
})

const unordered = (rows: Parameters<typeof normalizeRows>[0]) => sortRows(normalizeRows(rows))

function sqliteRows(db: Database, sql: string) {
  return unordered(db.exec(sql)[0]?.values ?? [])
}

function tableRows(snapshot: TxSnapshot, name: string) {
  const table = snapshot.tables.find((candidate) => candidate.name === name)
  return unordered(table?.rows.map((row) => row.values) ?? [])
}

async function demoDatabase(): Promise<Database> {
  const SQL = await initSqlJs()
  const db = new SQL.Database()
  db.run('CREATE TABLE accounts (id INTEGER PRIMARY KEY, owner TEXT, balance INTEGER)')
  for (const row of DEMO_TABLE.rows) db.run('INSERT INTO accounts VALUES (?, ?, ?)', row as never)
  return db
}

/**
 * The statements of committed transactions, in commit order. Under two-phase locking, running
 * them one transaction after another must give the same tables as the interleaved run did.
 */
function committedStatements(snapshot: TxSnapshot): string[] {
  const open = { A: [] as number[], B: [] as number[] }
  const serial: string[] = []
  for (const event of snapshot.events) {
    if (event.type === 'statement') open[event.session].push(event.statementId)
    if (event.type === 'rollback') open[event.session] = []
    if (event.type === 'commit') {
      for (const id of open[event.session]) {
        const record = snapshot.statements.find((candidate) => candidate.id === id)
        if (record?.outcome.status === 'done' && /^(insert|update|delete)/i.test(record.sql)) {
          serial.push(record.sql)
        }
      }
      open[event.session] = []
    }
  }
  return serial
}

describe('one session against SQLite', () => {
  const STATEMENTS = [
    'SELECT * FROM products WHERE price > 50',
    'UPDATE products SET price = price * 2 WHERE id % 3 = 0',
    'SELECT id, price * 2 AS doubled FROM products WHERE price BETWEEN 10 AND 80',
    "DELETE FROM orders WHERE status = 'cancelled' OR id > 17",
    "INSERT INTO customers (id, email, full_name, created_at) VALUES (1000, 'new@example.com', 'New Person', '2024-01-01 00:00:00'), (1001, 'two@example.com', 'Second', '2024-01-02 00:00:00')",
    "SELECT id, full_name FROM customers WHERE full_name LIKE 'A%' OR id > 15",
    "UPDATE customers SET full_name = full_name || ' Jr' WHERE id IN (2, 4, 1001)",
    'SELECT * FROM customers WHERE created_at IS NOT NULL AND NOT id = 3',
    'DELETE FROM order_items WHERE quantity >= 3',
  ]

  it('returns the same rows and leaves the same tables', async () => {
    const db = await loadIntoSqlite(schema, dataset)
    const simulator = new TxSimulator(toTxTables(schema, dataset))
    for (const sql of STATEMENTS) {
      simulator.run('A', sql)
      const record = simulator.snapshot().statements.at(-1)
      expect(record?.outcome.status, sql).toBe('done')
      if (sql.startsWith('SELECT')) {
        const rows = record?.outcome.status === 'done' ? (record.outcome.result?.rows ?? []) : []
        expect(unordered(rows), sql).toEqual(sqliteRows(db, sql))
      } else {
        db.run(sql)
      }
    }
    const end = simulator.snapshot()
    for (const table of schema.tables) {
      expect(tableRows(end, table.name), table.name).toEqual(
        sqliteRows(db, `SELECT * FROM ${table.name}`),
      )
    }
  })

  it('rolls back to exactly the starting tables', () => {
    const start = simulate(toTxTables(schema, dataset), [])
    const end = simulate(toTxTables(schema, dataset), [
      { kind: 'run', session: 'A', sql: `BEGIN; ${STATEMENTS.join('; ')}; ROLLBACK` },
    ])
    const values = (tables: TxTable[]) => tables.map((table) => table.rows)
    expect(values(end.tables)).toEqual(values(start.tables))
  })
})

describe('demos against SQLite', () => {
  const cases = TX_DEMOS.flatMap((demo) => ISOLATION_LEVELS.map((level) => [demo, level] as const))

  it.each(cases)(
    '$0.id at %s ends as its committed transactions run one by one',
    async (demo, level) => {
      const snapshot = simulate([DEMO_TABLE], demoCommands(demo, level))
      const db = await demoDatabase()
      for (const sql of committedStatements(snapshot)) db.run(sql)
      expect(tableRows(snapshot, 'accounts')).toEqual(sqliteRows(db, 'SELECT * FROM accounts'))
    },
  )
})
