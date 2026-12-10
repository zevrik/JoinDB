import initSqlJs from 'sql.js'
import { describe, expect, it } from 'vitest'
import { EXAMPLE_SCHEMA_SQL } from '../schema/exampleSchema'
import { parseSchemaSql } from '../schema/parseSchemaSql'
import type { Schema } from '../schema/types'
import { sequentialIds } from '../../test/ids'
import { loadIntoSqlite, normalizeRows, sortRows } from '../../test/sqlite'
import {
  csvField,
  datasetToSql,
  fileName,
  INSERT_BATCH,
  sqlLiteral,
  tableToCsv,
} from './exportData'
import { generateDataset } from './generateDataset'
import type { DataConfig } from './types'

function exampleSchema(): Schema {
  const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
  if (!parsed.ok) throw new Error(parsed.error.message)
  return parsed.schema
}

const schema = exampleSchema()
const config: DataConfig = {
  seed: 11,
  rowCounts: Object.fromEntries(schema.tables.map((table) => [table.id, INSERT_BATCH + 37])),
  generators: {},
}

/** A minimal RFC 4180 reader, to check the CSV parses back into the same cells. */
function readCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"'
        index += 1
      } else if (char === '"') quoted = false
      else field += char
    } else if (char === '"') quoted = true
    else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\r' && text[index + 1] === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      index += 1
    } else field += char
  }
  return rows
}

describe('SQL export', () => {
  it('writes literals that cannot break out of their quotes', () => {
    expect(sqlLiteral(null)).toBe('NULL')
    expect(sqlLiteral(true)).toBe('TRUE')
    expect(sqlLiteral(2.5)).toBe('2.5')
    expect(sqlLiteral(Number.NaN)).toBe('NULL')
    expect(sqlLiteral("O'Brien'); DROP TABLE x; --")).toBe("'O''Brien''); DROP TABLE x; --'")
  })

  it('loads into SQLite with foreign keys on and holds exactly the generated rows', async () => {
    const { dataset } = generateDataset(schema, config)
    const sql = datasetToSql(schema, dataset)
    const SQL = await initSqlJs()
    const exported = new SQL.Database()
    exported.run('PRAGMA foreign_keys = ON')
    exported.run(sql)
    const reference = await loadIntoSqlite(schema, dataset)

    for (const table of schema.tables) {
      const select = `SELECT * FROM ${table.name}`
      const actual = exported.exec(select)[0]?.values ?? []
      const expected = reference.exec(select)[0]?.values ?? []
      expect(actual).toHaveLength(INSERT_BATCH + 37)
      expect(sortRows(normalizeRows(actual))).toEqual(sortRows(normalizeRows(expected)))
    }
    expect(exported.exec('PRAGMA foreign_key_check')).toEqual([])
    // More rows than one batch: two INSERT statements per table.
    expect(sql.match(/^INSERT INTO "?orders"? /gm)).toHaveLength(2)
  })

  it('keeps text with quotes intact', async () => {
    const parsed = parseSchemaSql('CREATE TABLE notes (body TEXT);', sequentialIds())
    if (!parsed.ok) throw new Error(parsed.error.message)
    const table = parsed.schema.tables[0]
    if (!table) throw new Error('no table')
    const body = table.columns[0]?.id ?? ''
    const tricky = ["it's", "'); DROP TABLE notes; --", 'line\nbreak', '']
    const sql = datasetToSql(parsed.schema, {
      tables: [
        {
          tableId: table.id,
          name: 'notes',
          requestedRowCount: 4,
          rowCount: 4,
          columns: { [body]: tricky },
        },
      ],
    })
    const SQL = await initSqlJs()
    const database = new SQL.Database()
    database.run(sql)
    expect(database.exec('SELECT body FROM notes')[0]?.values.map(([value]) => value)).toEqual(
      tricky,
    )
  })
})

describe('CSV export', () => {
  it('quotes fields that need it and defuses formulas', () => {
    expect(csvField(null)).toBe('')
    expect(csvField(false)).toBe('false')
    expect(csvField('a,b')).toBe('"a,b"')
    expect(csvField('say "hi"')).toBe('"say ""hi"""')
    expect(csvField('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`)
    expect(csvField('@SUM(A1)')).toBe("'@SUM(A1)")
    expect(csvField('-5')).toBe('-5')
    expect(csvField('-1.5e3')).toBe('-1.5e3')
  })

  it('reads back into the generated rows', () => {
    const { dataset } = generateDataset(schema, config)
    const data = dataset.tables.find((table) => table.name === 'customers')
    const table = schema.tables.find((candidate) => candidate.id === data?.tableId)
    if (!data || !table) throw new Error('no customers')
    const rows = readCsv(tableToCsv(table, data))
    expect(rows[0]).toEqual(table.columns.map((column) => column.name))
    expect(rows).toHaveLength(data.rowCount + 1)
    rows.slice(1).forEach((row, index) => {
      expect(row).toEqual(
        table.columns.map((column) => {
          const value = data.columns[column.id]?.[index] ?? null
          return value === null ? '' : String(value)
        }),
      )
    })
  })
})

describe('fileName', () => {
  it('keeps only safe characters', () => {
    expect(fileName('My Shop / v2', 'sql')).toBe('My_Shop_v2.sql')
    expect(fileName('../../etc/passwd', 'csv')).toBe('etc_passwd.csv')
    expect(fileName('   ', 'csv')).toBe('joindb.csv')
  })
})
