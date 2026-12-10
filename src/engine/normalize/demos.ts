import type { TableRows } from './dataChecks'

export type NormalizeDemoId = 'enrollments' | 'tutoring'

export type NormalizeDemo = {
  id: NormalizeDemoId
  title: string
  summary: string
  name: string
  table: TableRows
  /** The dependencies, written as a user would type them. */
  fdText: string
}

export const NORMALIZE_DEMOS: readonly NormalizeDemo[] = [
  {
    id: 'enrollments',
    title: 'Course enrollments',
    summary: 'One wide table repeats every student and course. Split it into 2NF, then 3NF.',
    name: 'enrollments',
    table: {
      columns: [
        'student_id',
        'student_name',
        'course_id',
        'course_title',
        'instructor',
        'instructor_office',
        'grade',
      ],
      rows: [
        [1, 'Ana', 'C101', 'Databases', 'Ito', 'B-210', 'A'],
        [1, 'Ana', 'C102', 'Networks', 'Okafor', 'C-115', 'B'],
        [2, 'Ben', 'C101', 'Databases', 'Ito', 'B-210', 'B'],
        [2, 'Ben', 'C103', 'Algorithms', 'Ito', 'B-210', 'A'],
        [3, 'Chen', 'C102', 'Networks', 'Okafor', 'C-115', 'A'],
        [3, 'Chen', 'C103', 'Algorithms', 'Ito', 'B-210', 'C'],
        [4, 'Dee', 'C101', 'Databases', 'Ito', 'B-210', 'B'],
      ],
    },
    fdText: [
      'student_id -> student_name',
      'course_id -> course_title, instructor',
      'instructor -> instructor_office',
      'student_id, course_id -> grade',
    ].join('\n'),
  },
  {
    id: 'tutoring',
    title: 'Tutoring',
    summary: 'Already in 3NF. Going to BCNF removes the anomaly but loses a dependency.',
    name: 'tutoring',
    table: {
      columns: ['student', 'subject', 'tutor'],
      rows: [
        ['Ana', 'Maths', 'Park'],
        ['Ana', 'Physics', 'Rao'],
        ['Ben', 'Maths', 'Park'],
        ['Ben', 'Physics', 'Lee'],
        ['Chen', 'Maths', 'Kim'],
      ],
    },
    fdText: ['student, subject -> tutor', 'tutor -> subject'].join('\n'),
  },
]
