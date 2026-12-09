import { describe, expect, it } from 'vitest'
import { generateDataset } from '../../engine/data/generateDataset'
import { runQuery } from '../../engine/query/runQuery'
import type { JoinAlgorithm } from '../../engine/query/types'
import { EXAMPLE_SCHEMA_SQL } from '../../engine/schema/exampleSchema'
import { parseSchemaSql } from '../../engine/schema/parseSchemaSql'
import { sequentialIds } from '../../test/ids'
import { BUCKET_COUNT, bucketOf, joinViewAt, type HashView, type MergeView } from './joinState'

const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
if (!parsed.ok) throw new Error(parsed.error.message)
const schema = parsed.schema
const { dataset } = generateDataset(schema, {
  seed: 4,
  rowCounts: Object.fromEntries(schema.tables.map((table) => [table.id, 12])),
  generators: {},
})

const JOIN = 'SELECT c.full_name, o.id FROM customers c JOIN orders o ON o.customer_id = c.id'

function run(algorithm: JoinAlgorithm) {
  return runQuery(JOIN, schema, dataset, { joinAlgorithm: algorithm })
}

describe('bucketOf', () => {
  it('puts values SQL calls equal in the same bucket, and NULL in none', () => {
    expect(bucketOf(7)).toBe(bucketOf('7'))
    expect(bucketOf(true)).toBe(bucketOf(1))
    expect(bucketOf(null)).toBeNull()
    for (const value of [0, 1, 99, 'abc', -3.5]) {
      const bucket = bucketOf(value)
      expect(bucket).toBeGreaterThanOrEqual(0)
      expect(bucket).toBeLessThan(BUCKET_COUNT)
    }
  })
})

describe('joinViewAt', () => {
  it('is null when every join is a nested loop', () => {
    const { steps, plan } = run('nested')
    expect(joinViewAt(steps, plan, steps.length)).toBeNull()
  })

  it('fills the hash table from build steps, then lights the bucket each probe lands in', () => {
    const { steps, plan } = run('hash')
    const builds = steps.filter((step) => step.type === 'build')
    expect(builds).toHaveLength(12)

    const lastBuild = steps.findLastIndex((step) => step.type === 'build')
    const afterBuild = joinViewAt(steps, plan, lastBuild + 1)
    expect(afterBuild?.kind).toBe('hash')
    const hash = afterBuild as HashView
    expect(hash.built).toBe(12)
    expect(hash.probe).toBeNull()
    const filed = hash.buckets.reduce(
      (sum, bucket) => sum + bucket.entries.length + bucket.hidden,
      0,
    )
    expect(filed).toBe(builds.filter((step) => step.key !== null).length)

    // At the first match, the probed bucket holds the matched row in green.
    const firstMatch = steps.findIndex((step) => step.type === 'match')
    const matchStep = steps[firstMatch]
    const probing = joinViewAt(steps, plan, firstMatch + 1) as HashView
    expect(probing.name).toBe('hash(o.customer_id)')
    expect(probing.probe?.bucket).not.toBeNull()
    const probed = probing.buckets.filter((bucket) => bucket.probed)
    expect(probed).toHaveLength(1)
    const green = probed[0]?.entries.find((entry) => entry.tone === 'matched')
    expect(green?.rowId).toBe(matchStep?.type === 'match' ? matchStep.right : -1)
  })

  it('shows both sorted lanes and walks a pointer along them', () => {
    const { steps, plan, rows } = run('merge')
    const sorted = steps.findIndex((step) => step.type === 'sort' && step.side === 'inner')
    expect((joinViewAt(steps, plan, sorted) as MergeView).inner).toBeNull()

    const merge = joinViewAt(steps, plan, sorted + 1) as MergeView
    expect(merge.outer?.count).toBe(12)
    expect(merge.inner?.count).toBe(12)
    const keys = merge.inner?.entries.map((entry) => entry.key) ?? []
    expect(keys).toEqual([...keys].sort((a, b) => Number(a) - Number(b)))

    const done = joinViewAt(steps, plan, steps.length) as MergeView
    const matchedOrders = done.inner?.entries.filter((entry) => entry.tone === 'matched') ?? []
    expect(matchedOrders).toHaveLength(rows.length)
    expect(done.outer?.entries.filter((entry) => entry.current)).toHaveLength(1)
  })
})
