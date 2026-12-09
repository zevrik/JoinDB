import { describe, expect, it } from 'vitest'
import { EXAMPLE_SCHEMA_SQL } from '../engine/schema/exampleSchema'
import { parseSchemaSql } from '../engine/schema/parseSchemaSql'
import type { Schema } from '../engine/schema/types'
import { sequentialIds } from '../test/ids'
import { runDataJob } from './runDataJob'

function parse(sql: string): Schema {
  const result = parseSchemaSql(sql, sequentialIds())
  if (!result.ok) throw new Error(result.error.message)
  return result.schema
}

describe('runDataJob', () => {
  it('returns a valid summary of the generated data, not the rows', () => {
    const schema = parse(EXAMPLE_SCHEMA_SQL)
    const response = runDataJob({
      id: 3,
      schema,
      config: { seed: 1, rowCounts: {}, generators: {} },
      previewRows: 10,
    })
    if (!response.ok) throw new Error(response.message)

    expect(response.id).toBe(3)
    expect(response.result.valid).toBe(true)
    expect(response.result.issues).toEqual([])
    expect(response.result.summary.totalRows).toBe(5000)
    expect(response.result.summary.tables.every((table) => table.preview.length === 10)).toBe(true)
    expect(response.result.durationMs).toBeGreaterThan(0)
  })

  it('marks the result invalid and lists the broken constraint', () => {
    const schema = parse(
      'CREATE TABLE a (id INTEGER PRIMARY KEY, b_id INTEGER NOT NULL REFERENCES b (id)); CREATE TABLE b (id INTEGER PRIMARY KEY, a_id INTEGER REFERENCES a (id));',
    )
    const response = runDataJob({
      id: 1,
      schema,
      config: { seed: 1, rowCounts: {}, generators: {} },
      previewRows: 5,
    })
    if (!response.ok) throw new Error(response.message)
    expect(response.result.valid).toBe(false)
    expect(response.result.issues.map((issue) => issue.message)).toEqual([
      'a.b_id is left empty: b is filled later (the foreign keys form a loop).',
      'a.b_id has 1,000 empty values but is NOT NULL.',
    ])
  })
})
