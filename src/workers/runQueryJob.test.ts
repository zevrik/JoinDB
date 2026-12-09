import { describe, expect, it } from 'vitest'
import { EXAMPLE_SCHEMA_SQL } from '../engine/schema/exampleSchema'
import { parseSchemaSql } from '../engine/schema/parseSchemaSql'
import { sequentialIds } from '../test/ids'
import { runQueryJob } from './runQueryJob'

const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
if (!parsed.ok) throw new Error(parsed.error.message)
const schema = parsed.schema
const rows20 = Object.fromEntries(schema.tables.map((table) => [table.id, 20]))
const config = { seed: 3, rowCounts: rows20, generators: {} }

describe('runQueryJob', () => {
  it('runs a join and sends back steps plus the base rows they touch', () => {
    const response = runQueryJob({
      id: 4,
      schema,
      config,
      sql: 'SELECT c.full_name, o.id FROM customers c JOIN orders o ON o.customer_id = c.id',
    })
    if (!response.ok) throw new Error(response.message)
    const { result } = response

    expect(response.id).toBe(4)
    expect(result.rowCount).toBe(20)
    expect(result.truncated).toBe(false)
    expect(result.sources.map((source) => [source.alias, source.rowCount])).toEqual([
      ['c', 20],
      ['o', 20],
    ])
    // Every row a step points at is in the snapshot, so the stage can draw it.
    const shown = result.sources.map((source) => new Set(source.rows.map(([rowId]) => rowId)))
    for (const step of result.steps) {
      if (step.type === 'scan')
        expect(shown[step.table === 'c' ? 0 : 1]?.has(step.rowId)).toBe(true)
    }
    expect(result.sources[0]?.rows[0]?.[1]).toHaveLength(4)
  })

  it('returns SQL errors with their line', () => {
    const response = runQueryJob({
      id: 1,
      schema,
      config,
      sql: 'SELECT id\nFROM orders\nWHERE id = = 1',
    })
    expect(response).toMatchObject({ ok: false, line: 3 })
  })

  it('returns name errors from the binder', () => {
    const response = runQueryJob({ id: 1, schema, config, sql: 'SELECT nope FROM orders' })
    expect(response).toMatchObject({
      ok: false,
      message: 'Column "nope" does not exist in orders.',
    })
  })
})
