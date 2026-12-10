import { describe, expect, it } from 'vitest'
import { EXAMPLE_SCHEMA_SQL } from '../engine/schema/exampleSchema'
import { parseSchemaSql } from '../engine/schema/parseSchemaSql'
import { sequentialIds } from '../test/ids'
import { MAX_EXPORT_ROWS, runExportJob } from './runExportJob'

const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
if (!parsed.ok) throw new Error(parsed.error.message)
const schema = parsed.schema
const config = (rows: number) => ({
  seed: 9,
  rowCounts: Object.fromEntries(schema.tables.map((table) => [table.id, rows])),
  generators: {},
})

describe('runExportJob', () => {
  it('writes the whole dataset as SQL, the same every time', () => {
    const first = runExportJob({ id: 1, schema, config: config(20), format: { kind: 'sql' } })
    const again = runExportJob({ id: 2, schema, config: config(20), format: { kind: 'sql' } })
    if (!first.ok || !again.ok) throw new Error('export failed')
    expect(first.result.rows).toBe(20 * schema.tables.length)
    expect(first.result.text).toMatch(/^CREATE TABLE/)
    expect(again.result.text).toBe(first.result.text)
  })

  it('writes one table as CSV', () => {
    const table = schema.tables[0]
    if (!table) throw new Error('no table')
    const response = runExportJob({
      id: 1,
      schema,
      config: config(15),
      format: { kind: 'csv', tableId: table.id },
    })
    if (!response.ok) throw new Error(response.message)
    expect(response.result.rows).toBe(15)
    expect(response.result.text.split('\r\n')).toHaveLength(17)
  })

  it('refuses an export that is too big before generating anything', () => {
    const response = runExportJob({
      id: 1,
      schema,
      config: config(MAX_EXPORT_ROWS),
      format: { kind: 'sql' },
    })
    expect(response).toMatchObject({ ok: false, message: /more than the 1,000,000/ })
  })

  it('says when the table is gone', () => {
    expect(
      runExportJob({ id: 1, schema, config: config(10), format: { kind: 'csv', tableId: 'gone' } }),
    ).toMatchObject({ ok: false, message: 'That table no longer exists.' })
  })
})
