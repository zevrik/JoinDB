import { describe, expect, it } from 'vitest'
import {
  candidateKeys,
  closure,
  formatFd,
  groupFds,
  lostDependencies,
  minimalCover,
  parseFds,
  projectFds,
} from './fds'
import type { Fd } from './types'

const fd = (lhs: string, rhs: string): Fd => ({ lhs: lhs.split(''), rhs: rhs.split('') })
const show = (fds: readonly Fd[]) => fds.map(formatFd).sort()

describe('parseFds', () => {
  const columns = ['student_id', 'course_id', 'grade', 'zip', 'city']

  it('reads one dependency per line, matching column names ignoring case', () => {
    expect(parseFds('Student_ID, course_id -> grade\n\n-- a comment\nzip → city', columns)).toEqual(
      [
        { lhs: ['student_id', 'course_id'], rhs: ['grade'] },
        { lhs: ['zip'], rhs: ['city'] },
      ],
    )
  })

  it.each([
    ['zip city', 1, /columns -> columns/],
    ['zip -> ', 1, /right side is empty/],
    ['zip -> city\nstate -> zip', 2, /no column state/],
  ])('explains %j with its line', (text, line, message) => {
    expect(() => parseFds(text, columns)).toThrow(message)
    try {
      parseFds(text, columns)
    } catch (error) {
      expect(error).toMatchObject({ line })
    }
  })
})

describe('closure and keys', () => {
  const fds = [fd('A', 'B'), fd('B', 'C'), fd('CD', 'E')]

  it('follows dependencies transitively', () => {
    expect([...closure(['A'], fds)].sort()).toEqual(['A', 'B', 'C'])
    expect([...closure(['A', 'D'], fds)].sort()).toEqual(['A', 'B', 'C', 'D', 'E'])
  })

  it('finds every candidate key', () => {
    expect(candidateKeys(['A', 'B', 'C', 'D', 'E'], fds)).toEqual([['A', 'D']])
    // Two keys: AB and AC, since B and C determine each other.
    expect(
      candidateKeys(['A', 'B', 'C', 'D'], [fd('AB', 'D'), fd('B', 'C'), fd('C', 'B')]),
    ).toEqual([
      ['A', 'B'],
      ['A', 'C'],
    ])
  })

  it('treats a table with no dependencies as keyed by all its columns', () => {
    expect(candidateKeys(['A', 'B'], [])).toEqual([['A', 'B']])
  })
})

describe('minimalCover', () => {
  it('splits right sides, drops extra left columns and redundant dependencies', () => {
    const cover = minimalCover([fd('A', 'BC'), fd('B', 'C'), fd('AB', 'C'), fd('A', 'A')])
    expect(show(cover)).toEqual(['A -> B', 'B -> C'])
  })

  it('keeps an equivalent set', () => {
    const fds = [fd('AB', 'C'), fd('C', 'D'), fd('D', 'A'), fd('A', 'E')]
    const cover = minimalCover(fds)
    for (const start of ['A', 'B', 'C', 'D', 'AB', 'BC']) {
      expect([...closure(start.split(''), cover)].sort()).toEqual(
        [...closure(start.split(''), fds)].sort(),
      )
    }
  })

  it('groups dependencies by left side for display', () => {
    expect(show(groupFds([fd('A', 'B'), fd('A', 'C'), fd('B', 'C')]))).toEqual([
      'A -> B, C',
      'B -> C',
    ])
  })
})

describe('projectFds', () => {
  it('keeps dependencies that went through a column the table lost', () => {
    // A -> B -> C: a table with only A and C still has A -> C.
    expect(show(projectFds(['A', 'C'], [fd('A', 'B'), fd('B', 'C')]))).toEqual(['A -> C'])
  })

  it('drops dependencies about columns that are gone', () => {
    expect(projectFds(['A', 'B'], [fd('C', 'D')])).toEqual([])
  })
})

describe('lostDependencies', () => {
  it('finds a dependency no single table can check', () => {
    const fds = [fd('AB', 'C'), fd('C', 'B')]
    expect(
      show(
        lostDependencies(fds, [
          ['C', 'B'],
          ['A', 'C'],
        ]),
      ),
    ).toEqual(['A, B -> C'])
  })

  it('finds none when each dependency fits in a table or follows from those that do', () => {
    const fds = [fd('A', 'B'), fd('B', 'C')]
    expect(
      lostDependencies(fds, [
        ['A', 'B'],
        ['B', 'C'],
      ]),
    ).toEqual([])
  })
})
