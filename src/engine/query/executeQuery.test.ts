import { describe, expect, it } from 'vitest'
import { sequentialIds } from '../../test/ids'
import type { Dataset, Value } from '../data/types'
import { parseSchemaSql } from '../schema/parseSchemaSql'
import type { Schema } from '../schema/types'
import { runQuery } from './runQuery'
import { QueryError, WorkLimitError, type Step } from './types'

function catchError(action: () => unknown): unknown {
  try {
    action()
  } catch (error) {
    return error
  }
  throw new Error('expected an error')
}

const parsed = parseSchemaSql(
  `CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT);
   CREATE TABLE posts (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users (id), title TEXT);`,
  sequentialIds(),
)
if (!parsed.ok) throw new Error(parsed.error.message)
const schema: Schema = parsed.schema

/** A tiny hand-written dataset: 3 users, 3 posts; user 3 has no posts. */
function datasetOf(rows: Record<string, Record<string, Value[]>>): Dataset {
  return {
    tables: schema.tables.map((table) => {
      const byName = rows[table.name] ?? {}
      const columns = Object.fromEntries(table.columns.map((c) => [c.id, byName[c.name] ?? []]))
      const rowCount = Object.values(byName)[0]?.length ?? 0
      return { tableId: table.id, name: table.name, requestedRowCount: rowCount, rowCount, columns }
    }),
  }
}

const dataset = datasetOf({
  users: { id: [1, 2, 3], name: ['ada', 'bo', 'cy'] },
  posts: { id: [10, 11, 12], user_id: [1, 1, 2], title: ['a', 'b', 'c'] },
})

const run = (sql: string, options?: Parameters<typeof runQuery>[3]) =>
  runQuery(sql, schema, dataset, options)
const describeStep = (step: Step) => {
  switch (step.type) {
    case 'scan':
      return `scan ${step.table}#${step.rowId}`
    case 'match':
      return `match ${step.left}+${step.right}`
    case 'filter':
      return `filter #${step.rowId} ${step.passed ? 'pass' : 'fail'}`
    case 'emit':
      return `emit #${step.rowId}`
    case 'probe':
      return `probe ${String(step.key)}`
    case 'build':
      return `build ${step.table}#${step.rowId} under ${String(step.key)}`
    case 'sort':
      return `sort ${step.side} ${step.order.join(',')}`
  }
}

describe('executeQuery step log', () => {
  it('scans the inner table again for every outer row of a nested loop join', () => {
    const result = run('SELECT u.name, p.title FROM users u JOIN posts p ON p.user_id = u.id')
    expect(result.rows).toEqual([
      ['ada', 'a'],
      ['ada', 'b'],
      ['bo', 'c'],
    ])
    expect(result.steps.map(describeStep)).toEqual([
      'scan u#0',
      'scan p#0',
      'match 0+0',
      'emit #0',
      'scan p#1',
      'match 0+1',
      'emit #1',
      'scan p#2',
      'scan u#1',
      'scan p#0',
      'scan p#1',
      'scan p#2',
      'match 1+2',
      'emit #2',
      'scan u#2',
      'scan p#0',
      'scan p#1',
      'scan p#2',
    ])
    // 3 outer rows + 3 x 3 inner rows; one ON comparison per inner row.
    expect(result.cost).toEqual({ rowsExamined: 12, comparisons: 9, rowsEmitted: 3 })
  })

  it('records which base rows each matched row came from', () => {
    const result = run('SELECT u.name FROM users u JOIN posts p ON p.user_id = u.id')
    const matches = result.steps.filter((step) => step.type === 'match')
    expect(matches.map((step) => step.rows)).toEqual([
      [0, 0],
      [0, 1],
      [1, 2],
    ])
  })

  it('logs a LEFT JOIN miss with right = -1', () => {
    const result = run('SELECT u.name, p.title FROM users u LEFT JOIN posts p ON p.user_id = u.id')
    expect(result.rows.at(-1)).toEqual(['cy', null])
    expect(result.steps.filter((s) => s.type === 'match').at(-1)).toMatchObject({
      left: 2,
      right: -1,
      rows: [2, -1],
    })
  })

  it('logs every WHERE test with its outcome', () => {
    const result = run("SELECT name FROM users WHERE name <> 'bo'")
    expect(result.steps.map(describeStep)).toEqual([
      'scan users#0',
      'filter #0 pass',
      'emit #0',
      'scan users#1',
      'filter #1 fail',
      'scan users#2',
      'filter #2 pass',
      'emit #1',
    ])
  })

  it('stops scanning once LIMIT is reached when nothing needs sorting', () => {
    const result = run('SELECT name FROM users LIMIT 1')
    expect(result.rows).toEqual([['ada']])
    expect(result.cost.rowsExamined).toBe(1)
  })

  it('emits only after sorting, and counts sort comparisons', () => {
    const result = run('SELECT name FROM users ORDER BY name DESC')
    expect(result.rows).toEqual([['cy'], ['bo'], ['ada']])
    expect(result.steps.map((s) => s.type)).toEqual([
      'scan',
      'scan',
      'scan',
      'emit',
      'emit',
      'emit',
    ])
    expect(result.cost.comparisons).toBeGreaterThan(0)
  })

  it('filters groups with HAVING', () => {
    const result = run('SELECT user_id, COUNT(*) FROM posts GROUP BY user_id HAVING COUNT(*) > 1')
    expect(result.rows).toEqual([[1, 2]])
    expect(result.steps.filter((s) => s.type === 'filter').map(describeStep)).toEqual([
      'filter #0 pass',
      'filter #1 fail',
    ])
  })

  it('keeps a cost snapshot per recorded step that never goes down', () => {
    const result = run('SELECT u.name FROM users u JOIN posts p ON p.user_id = u.id')
    expect(result.costs).toHaveLength(result.steps.length)
    for (let i = 1; i < result.costs.length; i += 1) {
      expect(result.costs[i]?.rowsExamined).toBeGreaterThanOrEqual(
        result.costs[i - 1]?.rowsExamined ?? 0,
      )
    }
    // The last step is a scan; its ON comparison comes right after it, so totals can be ahead.
    expect(result.costs.at(-1)?.rowsExamined).toBe(result.cost.rowsExamined)
    expect(result.costs.at(-1)?.comparisons).toBeLessThanOrEqual(result.cost.comparisons)
  })

  it('records only the first steps, but still counts every step', () => {
    const result = run('SELECT u.name FROM users u JOIN posts p ON p.user_id = u.id', {
      maxRecordedSteps: 4,
    })
    expect(result.steps).toHaveLength(4)
    expect(result.totalSteps).toBe(18)
    expect(result.truncated).toBe(true)
    expect(result.cost.rowsExamined).toBe(12)
  })

  it('gives up with a clear error when a nested loop would do too much work', () => {
    expect(() => run('SELECT * FROM users a, users b, users c', { maxWork: 10 })).toThrow(
      /needs more than 10 steps/,
    )
  })

  it('marks the work limit apart from SQL errors, so callers can offer smaller data', () => {
    const limited = catchError(() =>
      run('SELECT * FROM users a, users b, users c', { maxWork: 10 }),
    )
    expect(limited).toBeInstanceOf(WorkLimitError)
    expect(limited).toBeInstanceOf(QueryError)
    expect(limited).toMatchObject({ limit: 10 })
    expect(catchError(() => run('SELECT nope FROM users'))).not.toBeInstanceOf(WorkLimitError)
  })

  it('runs a query without FROM once', () => {
    expect(run("SELECT 1 + 2, UPPER('x')").rows).toEqual([[3, 'X']])
  })

  it('describes the plan in execution order with node ids that match the steps', () => {
    const result = run(
      'SELECT u.name FROM users u JOIN posts p ON p.user_id = u.id WHERE p.id > 10 ORDER BY u.name LIMIT 5',
    )
    expect(result.plan.map((node) => node.id)).toEqual([
      'scan:0',
      'scan:1',
      'join:1',
      'filter:where',
      'sort',
      'limit',
      'project',
    ])
    expect(result.plan.find((node) => node.id === 'join:1')).toMatchObject({
      label: 'Nested loop join',
      detail: 'ON p.user_id = u.id',
      inputs: ['scan:0', 'scan:1'],
    })
    const planIds = new Set(result.plan.map((node) => node.id))
    expect(result.steps.every((step) => planIds.has(step.node))).toBe(true)
  })
})

describe('hash and merge join step logs', () => {
  const sql = 'SELECT u.name, p.title FROM users u LEFT JOIN posts p ON p.user_id = u.id'

  it('builds a hash table from one pass, then probes it once per outer row', () => {
    const result = run(sql, { joinAlgorithm: 'hash' })
    expect(result.steps.map(describeStep)).toEqual([
      'build p#0 under 1',
      'build p#1 under 1',
      'build p#2 under 2',
      'scan u#0',
      'probe 1',
      'match 0+0',
      'emit #0',
      'match 0+1',
      'emit #1',
      'scan u#1',
      'probe 2',
      'match 1+2',
      'emit #2',
      'scan u#2',
      'probe 3',
      'match 2+-1',
      'emit #3',
    ])
    // Each table read once: 3 posts into the hash table, 3 users.
    expect(result.cost.rowsExamined).toBe(6)
    expect(result.plan.find((node) => node.id === 'join:1')?.label).toBe('Hash left join')
  })

  it('sorts both sides on the key, then walks them together', () => {
    const result = run(sql, { joinAlgorithm: 'merge' })
    expect(result.steps.map(describeStep)).toEqual([
      'scan p#0',
      'scan p#1',
      'scan p#2',
      'scan u#0',
      'scan u#1',
      'scan u#2',
      'sort outer 0,1,2',
      'sort inner 0,1,2',
      'match 0+0',
      'emit #0',
      'match 0+1',
      'emit #1',
      'match 1+2',
      'emit #2',
      'match 2+-1',
      'emit #3',
    ])
    expect(result.rows).toEqual(run(sql).rows)
    expect(result.cost.rowsExamined).toBe(6)
  })

  it('leaves a NULL key unmatched in both algorithms', () => {
    const withNull = datasetOf({
      users: { id: [1, null], name: ['ada', 'nul'] },
      posts: { id: [10, 11], user_id: [null, 1], title: ['x', 'y'] },
    })
    for (const joinAlgorithm of ['hash', 'merge'] as const) {
      const result = runQuery(sql, schema, withNull, { joinAlgorithm })
      expect(result.rows).toEqual([
        ['ada', 'y'],
        ['nul', null],
      ])
    }
  })
})

describe('IN subqueries', () => {
  it('runs the subquery once and charges its work to the query', () => {
    const result = run(
      'SELECT title FROM posts WHERE user_id IN (SELECT id FROM users WHERE id < 2)',
    )
    expect(result.rows).toEqual([['a'], ['b']])
    // 3 users read and tested once, then 3 posts each checked against the 1-value list.
    expect(result.cost).toMatchObject({ rowsExamined: 6, comparisons: 6 })
    expect(result.plan.find((node) => node.id === 'subquery:0')).toMatchObject({
      kind: 'subquery',
      detail: 'id from users',
    })
    expect(result.plan.find((node) => node.id === 'filter:where')?.inputs).toContain('subquery:0')
    expect(result.nodeStats['subquery:0']).toEqual({ rowsIn: 3, rowsOut: 1 })
  })

  it('explains what it cannot run', () => {
    expect(() =>
      run(
        'SELECT u.name FROM users u WHERE u.id IN (SELECT p.user_id FROM posts p WHERE p.id = u.id)',
      ),
    ).toThrow(/reads the outer query’s tables/)
    expect(() => run('SELECT name FROM users WHERE id IN (SELECT id, title FROM posts)')).toThrow(
      'The SELECT inside IN ( ) must return exactly one column.',
    )
    expect(() => run('SELECT (SELECT 1) FROM users')).toThrow(/Only IN \(SELECT …\) subqueries/)
  })
})
