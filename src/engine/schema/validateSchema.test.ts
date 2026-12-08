import { describe, expect, it } from 'vitest'
import { sequentialIds } from '../../test/ids'
import { EXAMPLE_SCHEMA_SQL } from './exampleSchema'
import { parseSchemaSql } from './parseSchemaSql'
import type { Schema } from './types'
import { validateSchema } from './validateSchema'

function parse(sql: string): Schema {
  const result = parseSchemaSql(sql, sequentialIds())
  if (!result.ok) throw new Error(result.error.message)
  return result.schema
}

const messages = (sql: string) => validateSchema(parse(sql)).map((issue) => issue.message)

describe('validateSchema', () => {
  it('finds nothing wrong with the example schema', () => {
    expect(validateSchema(parse(EXAMPLE_SCHEMA_SQL))).toEqual([])
  })

  it('reports duplicate table and column names, ignoring case', () => {
    expect(messages('CREATE TABLE a (x INT, X INT); CREATE TABLE A (y INT);')).toEqual([
      'a has two columns named "X".',
      'There are two tables named "A".',
    ])
  })

  it('reports foreign keys to missing tables or columns', () => {
    expect(
      messages(
        'CREATE TABLE a (id INT PRIMARY KEY, b_id INT REFERENCES b (id), self_id INT REFERENCES a (nope));',
      ),
    ).toEqual([
      'a.b_id references table "b", which does not exist.',
      'a.self_id references a.nope, which does not exist.',
    ])
  })

  it('warns when a foreign key targets a column that is not unique', () => {
    const issues = validateSchema(
      parse('CREATE TABLE a (code INT); CREATE TABLE b (a_code INT REFERENCES a (code));'),
    )
    expect(issues).toMatchObject([
      { severity: 'warning', message: expect.stringMatching(/not a primary key/) },
    ])
  })

  it('reports empty names, types and tables', () => {
    const schema: Schema = {
      tables: [
        { id: 't1', name: '', columns: [] },
        {
          id: 't2',
          name: 'b',
          columns: [
            {
              id: 'c1',
              name: ' ',
              dataType: '',
              primaryKey: false,
              unique: false,
              notNull: false,
              defaultValue: null,
              references: null,
            },
          ],
        },
      ],
    }
    expect(validateSchema(schema).map((i) => i.message)).toEqual([
      'A table has no name.',
      '(unnamed table) has no columns.',
      'A column in b has no name.',
      'b.(unnamed column) has no type.',
    ])
  })
})
