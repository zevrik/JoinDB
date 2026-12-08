import { describe, expect, it } from 'vitest'
import { EXAMPLE_SCHEMA_SQL } from '../../engine/schema/exampleSchema'
import { parseSchemaSql } from '../../engine/schema/parseSchemaSql'
import { sequentialIds } from '../../test/ids'
import { foreignKeyEdges } from './foreignKeyEdges'

function parse(sql: string) {
  const result = parseSchemaSql(sql, sequentialIds())
  if (!result.ok) throw new Error(result.error.message)
  return result.schema
}

describe('foreignKeyEdges', () => {
  it('draws one edge per foreign key in the example schema', () => {
    const { tables } = parse(EXAMPLE_SCHEMA_SQL)
    const name = (id: string) => tables.find((t) => t.id === id)?.name
    const pairs = foreignKeyEdges(tables).map((e) => `${name(e.source)} -> ${name(e.target)}`)
    expect(pairs).toEqual([
      'orders -> customers',
      'order_items -> orders',
      'order_items -> products',
      'reviews -> products',
      'reviews -> customers',
    ])
  })

  it('connects the exact columns through their handles', () => {
    const { tables } = parse(
      'CREATE TABLE a (id INT PRIMARY KEY); CREATE TABLE b (a_id INT REFERENCES A (ID));',
    )
    const [a, b] = tables
    expect(foreignKeyEdges(tables)).toEqual([
      {
        id: `fk:${b?.columns[0]?.id}`,
        source: b?.id,
        sourceHandle: `${b?.columns[0]?.id}:out`,
        target: a?.id,
        targetHandle: `${a?.columns[0]?.id}:in`,
      },
    ])
  })

  it('skips foreign keys whose target does not exist yet', () => {
    const { tables } = parse('CREATE TABLE b (a_id INT REFERENCES missing (id));')
    expect(foreignKeyEdges(tables)).toEqual([])
  })
})
