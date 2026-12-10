import { describe, expect, it } from 'vitest'
import { sequentialIds } from '../../test/ids'
import { generateDataset } from '../data/generateDataset'
import { EXAMPLE_SCHEMA_SQL } from '../schema/exampleSchema'
import { parseSchemaSql } from '../schema/parseSchemaSql'
import { NORMALIZE_DEMOS } from './demos'
import { parseFds } from './fds'
import { reportOnData, SAMPLE_ROWS, tableRowsOf } from './report'

describe('reportOnData', () => {
  const demo = NORMALIZE_DEMOS[0]
  if (!demo) throw new Error('No demos')
  const fds = parseFds(demo.fdText, demo.table.columns)

  it('checks each dependency, suggests others and samples the rows', () => {
    const report = reportOnData(demo.table, fds, [])
    expect(report.rowCount).toBe(7)
    expect(report.sample.rows).toHaveLength(Math.min(SAMPLE_ROWS, 7))
    expect(report.checks.every((check) => check.holds)).toBe(true)
    expect(report.suggestions.length).toBeGreaterThan(0)
  })

  it('shows the two rows that break a dependency', () => {
    const [check] = reportOnData(
      demo.table,
      [{ lhs: ['instructor'], rhs: ['course_id'] }],
      [],
    ).checks
    expect(check?.holds).toBe(false)
    expect(check?.counterexample?.map((row) => [row[4], row[2]])).toEqual([
      ['Ito', 'C101'],
      ['Ito', 'C103'],
    ])
  })

  it('reports a join-back for every split it is given', () => {
    const report = reportOnData(demo.table, fds, [
      [demo.table.columns],
      // Grades split from courses: joining pairs every grade with every course of the student.
      [
        ['student_id', 'student_name', 'grade'],
        ['student_id', 'course_id', 'course_title', 'instructor', 'instructor_office'],
      ],
    ])
    expect(report.joinBacks.map((join) => join.lossless)).toEqual([true, false])
  })
})

describe('tableRowsOf', () => {
  it('turns a generated table into rows by column name, the same for the same seed', () => {
    const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
    if (!parsed.ok) throw new Error(parsed.error.message)
    const customers = parsed.schema.tables.find((table) => table.name === 'customers')
    if (!customers) throw new Error('No customers table')
    const config = { seed: 2, rowCounts: { [customers.id]: 12 }, generators: {} }
    const once = tableRowsOf(
      parsed.schema,
      generateDataset(parsed.schema, config).dataset,
      customers.id,
    )
    const again = tableRowsOf(
      parsed.schema,
      generateDataset(parsed.schema, config).dataset,
      customers.id,
    )
    expect(once.columns).toEqual(customers.columns.map((column) => column.name))
    expect(once.rows).toHaveLength(12)
    expect(again).toEqual(once)
  })
})
