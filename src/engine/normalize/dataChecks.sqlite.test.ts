import initSqlJs, { type Database } from 'sql.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { normalizeRows, sortRows } from '../../test/sqlite'
import { checkFd, joinBack, projectRows, suggestFds, type TableRows } from './dataChecks'
import { normalize } from './decompose'
import { NORMALIZE_DEMOS } from './demos'
import { formatFd, parseFds } from './fds'

let db: Database

function load(name: string, table: TableRows): void {
  db.run(`CREATE TABLE ${name} (${table.columns.join(', ')})`)
  const marks = table.columns.map(() => '?').join(', ')
  for (const row of table.rows) db.run(`INSERT INTO ${name} VALUES (${marks})`, row as never)
}

const rows = (sql: string) => sortRows(normalizeRows(db.exec(sql)[0]?.values ?? []))

beforeAll(async () => {
  const SQL = await initSqlJs()
  db = new SQL.Database()
  for (const demo of NORMALIZE_DEMOS) load(demo.name, demo.table)
})

describe.each(NORMALIZE_DEMOS)('$id against SQLite', (demo) => {
  const fds = parseFds(demo.fdText, demo.table.columns)

  it('agrees on which dependencies hold', () => {
    const singles = demo.table.columns.flatMap((lhs) =>
      demo.table.columns.filter((rhs) => rhs !== lhs).map((rhs) => ({ lhs: [lhs], rhs: [rhs] })),
    )
    for (const fd of [...fds, ...singles]) {
      const broken = db.exec(
        `SELECT 1 FROM ${demo.name} GROUP BY ${fd.lhs.join(', ')} HAVING COUNT(DISTINCT ${fd.rhs.join(" || '|' || ")}) > 1`,
      )
      expect(checkFd(fd, demo.table).holds, formatFd(fd)).toBe(broken.length === 0)
    }
  })

  it('projects each split table to the same distinct rows', () => {
    const steps = normalize({ name: demo.name, attributes: demo.table.columns }, fds, 'BCNF')
    for (const table of steps.at(-1)?.after ?? []) {
      const columns = table.attributes.join(', ')
      expect(sortRows(normalizeRows(projectRows(demo.table, table.attributes).rows))).toEqual(
        rows(`SELECT DISTINCT ${columns} FROM ${demo.name}`),
      )
    }
  })

  it('joins the split tables back to the original rows, as NATURAL JOIN does', () => {
    const steps = normalize({ name: demo.name, attributes: demo.table.columns }, fds, 'BCNF')
    const split = steps.at(-1)?.after ?? []
    const parts = split.map(
      (table) => `(SELECT DISTINCT ${table.attributes.join(', ')} FROM ${demo.name})`,
    )
    const columns = demo.table.columns.join(', ')
    const joined = rows(`SELECT DISTINCT ${columns} FROM ${parts.join(' NATURAL JOIN ')}`)
    expect(joined).toEqual(rows(`SELECT DISTINCT ${columns} FROM ${demo.name}`))
    expect(
      joinBack(
        demo.table,
        split.map((table) => table.attributes),
      ).lossless,
    ).toBe(true)
  })
})

describe('data checks', () => {
  const table: TableRows = {
    columns: ['id', 'zip', 'city'],
    rows: [
      [1, '10001', 'New York'],
      [2, '10001', 'New York'],
      [3, '94105', 'San Francisco'],
      [4, '94105', 'Oakland'],
    ],
  }

  it('gives two rows that break a dependency', () => {
    expect(checkFd({ lhs: ['zip'], rhs: ['city'] }, table)).toEqual({ holds: false, rows: [2, 3] })
  })

  it('counts NULLs as equal, as GROUP BY does', () => {
    const withNulls: TableRows = {
      columns: ['a', 'b'],
      rows: [
        [null, 1],
        [null, 2],
      ],
    }
    expect(checkFd({ lhs: ['a'], rhs: ['b'] }, withNulls).holds).toBe(false)
  })

  it('finds a lossy split: joining invents rows', () => {
    expect(
      joinBack(table, [
        ['id', 'zip'],
        ['zip', 'city'],
      ]),
    ).toMatchObject({
      lossless: false,
      extraRows: 2,
    })
  })

  it('suggests only dependencies with repeating left sides, each minimal', () => {
    const demo = NORMALIZE_DEMOS[0]
    if (!demo) throw new Error('No demos')
    const suggested = suggestFds(demo.table).map(formatFd)
    expect(suggested).toEqual(
      expect.arrayContaining([
        'student_id -> student_name',
        'course_id -> course_title, instructor, instructor_office',
        'instructor -> instructor_office',
      ]),
    )
    // (student_id, course_id) never repeats, so it proves nothing and is not suggested.
    expect(suggested.some((text) => text.startsWith('student_id, course_id ->'))).toBe(false)
  })
})
