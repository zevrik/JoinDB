import { describe, expect, it } from 'vitest'
import { sequentialIds } from '../../test/ids'
import type { Dataset, Value } from '../data/types'
import type { IndexDef } from '../index/types'
import { parseSchemaSql } from '../schema/parseSchemaSql'
import type { Schema } from '../schema/types'
import { runQuery } from './runQuery'
import type { Step } from './types'

const parsed = parseSchemaSql(
  `CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT);
   CREATE TABLE posts (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users (id), title TEXT);`,
  sequentialIds(),
)
if (!parsed.ok) throw new Error(parsed.error.message)
const schema: Schema = parsed.schema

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

/** 3 users, 3 posts; user 3 has no posts. */
const dataset = datasetOf({
  users: { id: [1, 2, 3], name: ['ada', 'bo', 'cy'] },
  posts: { id: [10, 11, 12], user_id: [1, 1, 2], title: ['a', 'b', 'c'] },
})

function indexOn(table: string, column: string): IndexDef {
  const found = schema.tables.find((t) => t.name === table)
  const columnId = found?.columns.find((c) => c.name === column)?.id
  if (!found || !columnId) throw new Error(`No ${table}.${column}`)
  return { tableId: found.id, columnId }
}

const run = (sql: string, indexes: IndexDef[] = []) => runQuery(sql, schema, dataset, { indexes })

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
      return `probe ${step.index} ${String(step.key)}`
  }
}

describe('index seeks', () => {
  it('reads only the matching rows and drops the filter the index answers', () => {
    const plain = run('SELECT title FROM posts WHERE user_id = 1')
    const indexed = run('SELECT title FROM posts WHERE user_id = 1', [indexOn('posts', 'user_id')])
    expect(indexed.rows).toEqual(plain.rows)
    expect(indexed.steps.map(describeStep)).toEqual([
      'probe idx_posts_user_id 1',
      'scan posts#0',
      'emit #0',
      'scan posts#1',
      'emit #1',
    ])
    expect(indexed.plan.map((node) => [node.id, node.kind, node.label, node.detail])).toEqual([
      ['scan:0', 'seek', 'Index seek posts', 'idx_posts_user_id: posts.user_id = 1'],
      ['project', 'project', 'Result', 'title'],
    ])
    expect(indexed.usedIndexes).toEqual(['idx_posts_user_id'])
    // 2 comparisons down the 3 keys, then 2 matches and the key past the end.
    expect(indexed.cost).toEqual({ rowsExamined: 2, comparisons: 5, rowsEmitted: 2 })
    expect(plain.cost.rowsExamined).toBe(3)
  })

  it('keeps the rest of WHERE as a filter', () => {
    const result = run("SELECT id FROM posts WHERE user_id = 1 AND title <> 'a'", [
      indexOn('posts', 'user_id'),
    ])
    expect(result.rows).toEqual([[11]])
    expect(result.plan.find((node) => node.id === 'filter:where')?.detail).toBe(
      "WHERE posts.title <> 'a'",
    )
  })

  it('scans instead when the index would return every row anyway', () => {
    const result = run('SELECT id FROM posts WHERE user_id >= 1', [indexOn('posts', 'user_id')])
    expect(result.usedIndexes).toEqual([])
    expect(result.plan[0]?.kind).toBe('scan')
  })

  it('does not use a text index for a number, where its order cannot answer', () => {
    const result = run('SELECT id FROM users WHERE name = 5', [indexOn('users', 'name')])
    expect(result.usedIndexes).toEqual([])
    expect(result.rows).toEqual([])
  })
})

describe('index lookups in a nested loop join', () => {
  const sql = 'SELECT u.name, p.title FROM users u JOIN posts p ON p.user_id = u.id'

  it('searches the inner index once per outer row instead of re-reading the table', () => {
    const plain = run(sql)
    const indexed = run(sql, [indexOn('posts', 'user_id')])
    expect(indexed.rows).toEqual(plain.rows)
    expect(indexed.steps.map(describeStep)).toEqual([
      'scan u#0',
      'probe idx_posts_user_id 1',
      'scan p#0',
      'match 0+0',
      'emit #0',
      'scan p#1',
      'match 0+1',
      'emit #1',
      'scan u#1',
      'probe idx_posts_user_id 2',
      'scan p#2',
      'match 1+2',
      'emit #2',
      'scan u#2',
      'probe idx_posts_user_id 3',
    ])
    expect(indexed.cost.rowsExamined).toBe(6)
    expect(plain.cost.rowsExamined).toBe(12)
    const labels = indexed.plan.map((node) => [node.id, node.kind, node.label, node.detail])
    expect(labels).toContainEqual([
      'scan:1',
      'lookup',
      'Index lookup posts AS p',
      'idx_posts_user_id: p.user_id = u.id',
    ])
    expect(labels).toContainEqual(['join:1', 'join', 'Index nested loop join', null])
  })

  it('keeps LEFT JOIN misses, and leaves a WHERE on the inner table alone', () => {
    const left =
      "SELECT u.id, p.id FROM users u LEFT JOIN posts p ON p.user_id = u.id WHERE p.title <> 'b'"
    const indexed = run(left, [indexOn('posts', 'user_id'), indexOn('posts', 'title')])
    expect(indexed.rows).toEqual(run(left).rows)
    expect(indexed.usedIndexes).toEqual(['idx_posts_user_id'])
    expect(indexed.steps.map(describeStep)).toContain('match 2+-1')
  })

  it('checks every row when a lookup key does not fit the index', () => {
    const odd = 'SELECT u.id, p.id FROM users u JOIN posts p ON p.title = u.id'
    const indexed = run(odd, [indexOn('posts', 'title')])
    expect(indexed.usedIndexes).toEqual(['idx_posts_title'])
    expect(indexed.rows).toEqual(run(odd).rows)
    expect(indexed.cost.rowsExamined).toBe(run(odd).cost.rowsExamined)
  })
})

describe('node stats', () => {
  it('counts rows into and out of every plan node', () => {
    const result = run('SELECT id FROM users WHERE id > 1 ORDER BY id LIMIT 1')
    expect(result.nodeStats).toEqual({
      'scan:0': { rowsIn: 3, rowsOut: 3 },
      'filter:where': { rowsIn: 3, rowsOut: 2 },
      sort: { rowsIn: 2, rowsOut: 2 },
      limit: { rowsIn: 2, rowsOut: 1 },
      project: { rowsIn: 1, rowsOut: 1 },
    })
  })

  it('counts a join’s tested pairs and matches, and the groups out of an aggregate', () => {
    const result = run(
      'SELECT u.id, COUNT(*) FROM users u JOIN posts p ON p.user_id = u.id GROUP BY u.id',
    )
    expect(result.nodeStats['join:1']).toEqual({ rowsIn: 9, rowsOut: 3 })
    expect(result.nodeStats.aggregate).toEqual({ rowsIn: 3, rowsOut: 2 })
  })
})
