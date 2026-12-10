import { describe, expect, it } from 'vitest'
import { generateDataset } from '../engine/data/generateDataset'
import { EXAMPLE_SCHEMA_SQL } from '../engine/schema/exampleSchema'
import { parseSchemaSql } from '../engine/schema/parseSchemaSql'
import { sequentialIds } from '../test/ids'
import { runTxJob } from './runTxJob'

describe('runTxJob', () => {
  it('returns the first 20 rows of the full dataset for each table', () => {
    const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
    if (!parsed.ok) throw new Error(parsed.error.message)
    const config = { seed: 4, rowCounts: {}, generators: {} }
    const response = runTxJob({ id: 7, schema: parsed.schema, config })
    if (!response.ok) throw new Error(response.message)

    expect(response.id).toBe(7)
    const { dataset } = generateDataset(parsed.schema, config)
    const orders = parsed.schema.tables.find((table) => table.name === 'orders')
    const data = dataset.tables.find((table) => table.tableId === orders?.id)
    const tx = response.result.tables.find((table) => table.name === 'orders')
    expect(tx?.rows).toHaveLength(20)
    expect(tx?.rows.map((row) => row[0])).toEqual(
      data?.columns[orders?.columns[0]?.id ?? '']?.slice(0, 20),
    )
  })
})
