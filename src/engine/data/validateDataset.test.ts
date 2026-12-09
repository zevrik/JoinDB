import { describe, expect, it } from 'vitest'
import { sequentialIds } from '../../test/ids'
import { parseSchemaSql } from '../schema/parseSchemaSql'
import type { Schema } from '../schema/types'
import type { Dataset, Value } from './types'
import { validateDataset } from './validateDataset'

function parse(sql: string): Schema {
  const result = parseSchemaSql(sql, sequentialIds())
  if (!result.ok) throw new Error(result.error.message)
  return result.schema
}

/** Builds a dataset from column names, so tests can write rows by hand. */
function datasetOf(schema: Schema, rows: Record<string, Record<string, Value[]>>): Dataset {
  return {
    tables: schema.tables.map((table) => {
      const byName = rows[table.name] ?? {}
      const columns = Object.fromEntries(
        table.columns.map((column) => [column.id, byName[column.name] ?? []]),
      )
      const rowCount = Object.values(byName)[0]?.length ?? 0
      return { tableId: table.id, name: table.name, requestedRowCount: rowCount, rowCount, columns }
    }),
  }
}

const schema = parse(`
  CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE);
  CREATE TABLE posts (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users (id));
  CREATE TABLE likes (user_id INTEGER NOT NULL, post_id INTEGER NOT NULL, PRIMARY KEY (user_id, post_id));
`)

const messages = (dataset: Dataset) =>
  validateDataset(schema, dataset).map((issue) => issue.message)

describe('validateDataset', () => {
  it('accepts a valid dataset', () => {
    const dataset = datasetOf(schema, {
      users: { id: [1, 2], email: ['a@x.io', 'b@x.io'] },
      posts: { id: [1, 2, 3], user_id: [1, 1, null] },
      likes: { user_id: [1, 1], post_id: [1, 2] },
    })
    expect(messages(dataset)).toEqual([])
  })

  it('finds repeated keys, empty NOT NULL values and orphaned foreign keys', () => {
    const dataset = datasetOf(schema, {
      users: { id: [1, 1], email: ['a@x.io', null] },
      posts: { id: [1, 2], user_id: [1, 9] },
      likes: { user_id: [1, 1], post_id: [2, 2] },
    })
    expect(messages(dataset)).toEqual([
      'users.id has 1 repeated values but must be unique.',
      'users.email has 1 empty values but is NOT NULL.',
      'posts.user_id has 1 values with no matching users.id.',
      'likes has 1 repeated (user_id, post_id) keys.',
    ])
  })

  it('treats the number 1 and the text "1" as different keys', () => {
    const dataset = datasetOf(schema, {
      users: { id: [1], email: ['a@x.io'] },
      posts: { id: [1], user_id: ['1'] },
      likes: {},
    })
    expect(messages(dataset)).toEqual(['posts.user_id has 1 values with no matching users.id.'])
  })
})
