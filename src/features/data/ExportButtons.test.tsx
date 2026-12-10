// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DataConfig } from '../../engine/data/types'
import { EXAMPLE_SCHEMA_SQL } from '../../engine/schema/exampleSchema'
import { parseSchemaSql } from '../../engine/schema/parseSchemaSql'
import type { Schema } from '../../engine/schema/types'
import { sequentialIds } from '../../test/ids'
import type { ExportFormat } from '../../workers/exportProtocol'
import { runExportJob } from '../../workers/runExportJob'
import { ExportButtons } from './ExportButtons'

const downloads = vi.hoisted(() => ({
  files: [] as { name: string; text: string; type: string }[],
}))
vi.mock('../../lib/download', () => ({
  downloadTextFile: (name: string, text: string, type: string) =>
    downloads.files.push({ name, text, type }),
}))
// jsdom has no Web Workers: run the real export job in-process.
vi.mock('../../workers/exportWorkerClient', async () => {
  const { JobError } = await import('../../workers/jobClient')
  return {
    createExportWorkerClient: () => ({
      run: (schema: Schema, config: DataConfig, format: ExportFormat) => {
        const response = runExportJob({ id: 1, schema, config, format })
        return response.ok
          ? Promise.resolve(response.result)
          : Promise.reject(new JobError(response.message))
      },
      dispose: () => {},
    }),
  }
})

const parsed = parseSchemaSql(EXAMPLE_SCHEMA_SQL, sequentialIds())
if (!parsed.ok) throw new Error(parsed.error.message)
const schema = parsed.schema
const config = (rows: number): DataConfig => ({
  seed: 3,
  rowCounts: Object.fromEntries(schema.tables.map((table) => [table.id, rows])),
  generators: {},
})

describe('ExportButtons', () => {
  beforeEach(() => {
    downloads.files = []
  })

  it('downloads every table as SQL inserts and one table as CSV', async () => {
    const customers = schema.tables[0]
    render(<ExportButtons schema={schema} config={config(10)} name="My shop" table={customers} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Export SQL inserts' }))
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Export customers as CSV' }))
    })
    expect(downloads.files.map(({ name, type }) => [name, type])).toEqual([
      ['My_shop.sql', 'application/sql'],
      ['customers.csv', 'text/csv'],
    ])
    expect(downloads.files[0]?.text).toMatch(/INSERT INTO "?customers"?/)
    expect(downloads.files[1]?.text.split('\r\n')[0]).toBe('id,email,full_name,created_at')
  })

  it('explains an export that is too big', async () => {
    render(<ExportButtons schema={schema} config={config(400_000)} name="big" />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Export SQL inserts' }))
    })
    expect((await screen.findByRole('alert')).textContent).toMatch(/Lower the row counts/)
    expect(downloads.files).toEqual([])
  })
})
