// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { EXAMPLE_SCHEMA_SQL } from '../../engine/schema/exampleSchema'
import { parseSchemaSql } from '../../engine/schema/parseSchemaSql'
import { EMPTY_SCHEMA } from '../../engine/schema/types'
import { sequentialIds } from '../../test/ids'
import { installLayoutMocks } from '../../test/layoutMocks'
import type { NormalizeJobRequest } from '../../workers/normalizeProtocol'
import { runNormalizeJob } from '../../workers/runNormalizeJob'
import { dataStore } from '../data'
import { schemaStore } from '../schema'
import { NormalizeLab } from './NormalizeLab'
import { normalizeStore } from './normalizeStore'

// jsdom has no Web Workers: run the real job in-process.
vi.mock('../../workers/normalizeWorkerClient', () => ({
  createNormalizeWorkerClient: () => ({
    run: (request: Omit<NormalizeJobRequest, 'id'>) => {
      const response = runNormalizeJob({ ...request, id: 1 })
      return response.ok ? Promise.resolve(response.result) : Promise.reject(new Error('failed'))
    },
    dispose: () => {},
  }),
}))

beforeAll(() => installLayoutMocks())

beforeEach(() => {
  normalizeStore.setState(normalizeStore.getInitialState())
  schemaStore.setState({ schema: EMPTY_SCHEMA })
})

const dependencies = () => screen.getByRole('textbox', { name: 'Functional dependencies' })
const table = (name: string) => screen.getByRole('region', { name: `Table ${name}` })

describe('NormalizeLab with the enrollments demo', () => {
  it('starts on the demo when the project has no tables, and checks every dependency', () => {
    render(<NormalizeLab />)
    expect(screen.getByRole('heading', { name: 'enrollments is in 1NF' })).toBeTruthy()
    const checks = screen.getByRole('list', { name: 'Checked against the data' })
    expect(within(checks).getAllByText('Holds in all 7 rows.')).toHaveLength(4)
  })

  it('says the table is a demo when the project is empty, and links to the Schema tab', () => {
    const onOpenSchema = vi.fn()
    render(<NormalizeLab onOpenSchema={onOpenSchema} />)
    expect(screen.getByText(/no tables yet, so this starts on a demo/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Open Schema' }))
    expect(onOpenSchema).toHaveBeenCalledOnce()
  })

  it('splits one step at a time into 3NF, each split lossless', async () => {
    render(<NormalizeLab />)
    fireEvent.click(screen.getByRole('button', { name: 'Split' }))
    expect(table('courses')).toBeTruthy()
    expect(screen.getByText(/move to courses, keyed by course_id/)).toBeTruthy()
    expect(screen.getByText(/Lossless: joining these tables gives back all 7 rows/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Show all' }))
    expect(screen.getByText('Split 3 of 3')).toBeTruthy()
    for (const name of ['enrollments', 'students', 'courses', 'instructors']) {
      expect(within(table(name)).getByText('BCNF')).toBeTruthy()
    }
    expect(
      within(table('instructors')).getByRole('columnheader', { name: 'instructor (key)' }),
    ).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    // The card leaves with an exit animation.
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Table instructors' })).toBeNull(),
    )
  })

  it('steps through the splits with the arrow keys, but not while typing', () => {
    render(<NormalizeLab />)
    fireEvent.keyDown(document.body, { key: 'ArrowRight' })
    fireEvent.keyDown(document.body, { key: 'ArrowRight' })
    expect(screen.getByText('Split 2 of 3')).toBeTruthy()
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' })
    expect(screen.getByText('Split 1 of 3')).toBeTruthy()

    fireEvent.keyDown(dependencies(), { key: 'ArrowRight' })
    expect(screen.getByText('Split 1 of 3')).toBeTruthy()

    fireEvent.keyDown(document.body, { key: 'ArrowLeft' })
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' })
    expect(screen.getByText('Split 0 of 3')).toBeTruthy()
  })

  it('shows the two rows that break a dependency you type', () => {
    render(<NormalizeLab />)
    fireEvent.change(dependencies(), { target: { value: 'instructor -> course_id' } })
    expect(
      screen.getByText(
        /Breaks: instructor = Ito goes with course_id = C101 and with course_id = C103/,
      ),
    ).toBeTruthy()
  })

  it('points at the line of a mistake', () => {
    render(<NormalizeLab />)
    fireEvent.change(dependencies(), {
      target: { value: 'student_id -> student_name\nnope -> grade' },
    })
    expect(screen.getByRole('alert').textContent).toBe('Line 2: There is no column nope.')
  })
})

describe('NormalizeLab with the tutoring demo', () => {
  it('warns that BCNF loses a dependency', () => {
    render(<NormalizeLab />)
    fireEvent.change(screen.getByLabelText('Table'), { target: { value: 'demo:tutoring' } })
    expect(screen.getByRole('heading', { name: 'tutoring is in 3NF' })).toBeTruthy()
    expect(screen.getByText('Already in 3NF')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'BCNF' }))
    fireEvent.click(screen.getByRole('button', { name: 'Split' }))
    expect(screen.getByText(/No single table can check/).textContent).toContain(
      'student, subject -> tutor',
    )
  })
})

describe("NormalizeLab with the project's tables", () => {
  it('checks the starter dependency against the generated rows', async () => {
    const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
    if (!parsed.ok) throw new Error(parsed.error.message)
    schemaStore.setState({ schema: parsed.schema })
    dataStore.getState().setRowCounts(
      parsed.schema.tables.map((item) => item.id),
      30,
    )
    render(<NormalizeLab />)
    expect((dependencies() as HTMLTextAreaElement).value).toContain(
      'id -> email, full_name, created_at',
    )
    expect(screen.getByRole('heading', { name: 'customers is in BCNF' })).toBeTruthy()
    expect(await screen.findByText('Holds in all 30 rows.', {}, { timeout: 3000 })).toBeTruthy()
  })
})
