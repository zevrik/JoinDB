import { describe, expect, it } from 'vitest'
import { sequentialIds } from '../../test/ids'
import { parseSchemaSql } from './parseSchemaSql'
import { reconcileIds } from './reconcileIds'
import type { Schema } from './types'

function parse(sql: string, prefix: string): Schema {
  const result = parseSchemaSql(sql, sequentialIds(prefix))
  if (!result.ok) throw new Error(result.error.message)
  return result.schema
}

const BEFORE = 'CREATE TABLE users (id INT, name TEXT); CREATE TABLE teams (id INT);'

describe('reconcileIds', () => {
  const previous = parse(BEFORE, 'old')

  it('keeps ids of tables and columns that are still there, by name', () => {
    const next = reconcileIds(
      previous,
      parse(
        'CREATE TABLE TEAMS (id INT, label TEXT); CREATE TABLE users (id INT, name TEXT);',
        'new',
      ),
    )
    const users = next.tables.find((t) => t.name === 'users')
    const teams = next.tables.find((t) => t.name === 'TEAMS')
    expect(users?.id).toBe(previous.tables[0]?.id)
    expect(users?.columns.map((c) => c.id)).toEqual(previous.tables[0]?.columns.map((c) => c.id))
    expect(teams?.id).toBe(previous.tables[1]?.id)
    expect(teams?.columns[1]?.id).toMatch(/^new-/)
  })

  it('treats a changed name at the same position as a rename', () => {
    const next = reconcileIds(
      previous,
      parse('CREATE TABLE members (id INT, full_name TEXT); CREATE TABLE teams (id INT);', 'new'),
    )
    expect(next.tables[0]?.id).toBe(previous.tables[0]?.id)
    expect(next.tables[0]?.columns[1]?.id).toBe(previous.tables[0]?.columns[1]?.id)
  })

  it('gives new tables new ids', () => {
    const next = reconcileIds(previous, parse(`${BEFORE} CREATE TABLE tags (id INT);`, 'new'))
    expect(next.tables[2]?.id).toMatch(/^new-/)
  })

  it('does not reuse the id of a table that moved elsewhere', () => {
    // "users" moved to position 1 and a new table took position 0: it must not steal users' id.
    const next = reconcileIds(
      previous,
      parse('CREATE TABLE tags (id INT); CREATE TABLE users (id INT, name TEXT);', 'new'),
    )
    expect(next.tables[1]?.id).toBe(previous.tables[0]?.id)
    expect(next.tables[0]?.id).toMatch(/^new-/)
  })
})
