import { describe, expect, it } from 'vitest'
import { joinBack } from './dataChecks'
import { decomposeStep, nameFor, normalize } from './decompose'
import { NORMALIZE_DEMOS } from './demos'
import { formatFd, lostDependencies, parseFds } from './fds'
import { analyze } from './normalForms'
import type { Relation } from './types'

function demo(id: string) {
  const found = NORMALIZE_DEMOS.find((candidate) => candidate.id === id)
  if (!found) throw new Error(`No demo ${id}`)
  const relation: Relation = { name: found.name, attributes: found.table.columns }
  return { ...found, relation, fds: parseFds(found.fdText, found.table.columns) }
}

const shapes = (relations: readonly Relation[]) =>
  relations.map((relation) => `${relation.name}(${relation.attributes.join(', ')})`)

describe('analyze', () => {
  it('puts the enrollments table in 1NF because of partial dependencies', () => {
    const { relation, fds } = demo('enrollments')
    const analysis = analyze(relation, fds)
    expect(analysis.form).toBe('1NF')
    expect(analysis.keys).toEqual([['student_id', 'course_id']])
    const partial = analysis.violations.filter((v) => v.form === '2NF').map((v) => formatFd(v.fd))
    expect(partial).toEqual(
      expect.arrayContaining([
        'student_id -> student_name',
        'course_id -> course_title',
        'course_id -> instructor',
        // Only through instructor, but still a dependency on part of the key.
        'course_id -> instructor_office',
      ]),
    )
    expect(analysis.violations.find((v) => v.form === '2NF')?.reason).toMatch(
      /only part of the key \(student_id, course_id\)/,
    )
  })

  it('puts the tutoring table in 3NF but not BCNF', () => {
    const { relation, fds } = demo('tutoring')
    const analysis = analyze(relation, fds)
    expect(analysis.form).toBe('3NF')
    expect(analysis.keys).toEqual([
      ['student', 'subject'],
      ['student', 'tutor'],
    ])
    expect(analysis.violations).toMatchObject([
      { form: 'BCNF', fd: { lhs: ['tutor'], rhs: ['subject'] } },
    ])
  })

  it('says a table keyed by one column with no other dependencies is in BCNF', () => {
    const analysis = analyze({ name: 't', attributes: ['id', 'a', 'b'] }, [
      { lhs: ['id'], rhs: ['a', 'b'] },
    ])
    expect(analysis).toMatchObject({ form: 'BCNF', keys: [['id']], violations: [] })
  })

  it('finds a transitive dependency as a 3NF problem', () => {
    const analysis = analyze({ name: 't', attributes: ['id', 'zip', 'city'] }, [
      { lhs: ['id'], rhs: ['zip'] },
      { lhs: ['zip'], rhs: ['city'] },
    ])
    expect(analysis.form).toBe('2NF')
    expect(analysis.violations).toMatchObject([
      { form: '3NF', fd: { lhs: ['zip'], rhs: ['city'] } },
    ])
  })
})

describe('normalize', () => {
  it('splits enrollments into 2NF, one partial dependency at a time', () => {
    const { relation, fds } = demo('enrollments')
    const steps = normalize(relation, fds, '2NF')
    expect(steps.map((step) => step.created.name)).toEqual(['courses', 'students'])
    expect(shapes(steps.at(-1)?.after ?? [])).toEqual([
      'enrollments(student_id, course_id, grade)',
      'students(student_id, student_name)',
      'courses(course_id, course_title, instructor, instructor_office)',
    ])
    expect(steps[0]?.explanation).toMatch(/move to courses, keyed by course_id/)
  })

  it('goes on to 3NF by moving the instructor office out of courses', () => {
    const { relation, fds } = demo('enrollments')
    const steps = normalize(relation, fds, '3NF')
    expect(steps).toHaveLength(3)
    expect(steps[2]?.because.form).toBe('3NF')
    const end = steps.at(-1)?.after ?? []
    expect(shapes(end)).toContain('instructors(instructor, instructor_office)')
    expect(shapes(end)).toContain('courses(course_id, course_title, instructor)')
    for (const table of end) expect(analyze(table, fds).form).toBe('BCNF')
    expect(
      lostDependencies(
        fds,
        end.map((table) => table.attributes),
      ),
    ).toEqual([])
  })

  it('every step joins back to exactly the original rows', () => {
    const { relation, fds, table } = demo('enrollments')
    for (const step of normalize(relation, fds, 'BCNF')) {
      expect(
        joinBack(
          table,
          step.after.map((r) => r.attributes),
        ),
      ).toMatchObject({
        lossless: true,
        extraRows: 0,
      })
    }
  })

  it('stops at 3NF for tutoring, and BCNF loses student, subject -> tutor', () => {
    const { relation, fds, table } = demo('tutoring')
    expect(normalize(relation, fds, '3NF')).toEqual([])
    const steps = normalize(relation, fds, 'BCNF')
    const end = steps.at(-1)?.after ?? []
    expect(shapes(end)).toEqual(['tutoring(student, tutor)', 'tutors(subject, tutor)'])
    expect(
      lostDependencies(
        fds,
        end.map((r) => r.attributes),
      ).map(formatFd),
    ).toEqual(['student, subject -> tutor'])
    expect(
      joinBack(
        table,
        end.map((r) => r.attributes),
      ).lossless,
    ).toBe(true)
  })

  it('returns null when nothing is left to fix', () => {
    const { relation, fds } = demo('tutoring')
    expect(decomposeStep([relation], fds, '3NF')).toBeNull()
  })
})

describe('size limits', () => {
  const columns = (count: number) => Array.from({ length: count }, (_, index) => `c${index}`)

  it('normalizes a 16-column chain of dependencies within the test timeout', () => {
    const attributes = columns(16)
    const fds = attributes
      .slice(0, -1)
      .map((name, index) => ({ lhs: [name], rhs: [attributes[index + 1] ?? ''] }))
    const end = normalize({ name: 't', attributes }, fds, 'BCNF').at(-1)?.after ?? []
    expect(end).toHaveLength(15)
    for (const table of end) expect(analyze(table, fds).form).toBe('BCNF')
    expect(
      lostDependencies(
        fds,
        end.map((table) => table.attributes),
      ),
    ).toEqual([])
  })

  it('refuses a table wider than the helper can handle exactly', () => {
    expect(() => analyze({ name: 't', attributes: columns(17) }, [])).toThrow(/up to 16/)
  })
})

describe('nameFor', () => {
  it('names a new table after its key, avoiding names in use', () => {
    expect(nameFor(['course_id'], [])).toBe('courses')
    expect(nameFor(['class'], [])).toBe('classes')
    expect(nameFor(['city'], [])).toBe('cities')
    expect(nameFor(['tutor'], ['tutors'])).toBe('tutors_2')
    expect(nameFor(['zip', 'country'], [])).toBe('zip_country')
  })
})
