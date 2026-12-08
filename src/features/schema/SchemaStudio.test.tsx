// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { EMPTY_SCHEMA } from '../../engine/schema/types'
import { installLayoutMocks } from '../../test/layoutMocks'
import { schemaStore } from './schemaStore'
import { SchemaStudio } from './SchemaStudio'

const editorText = () => document.querySelector('.cm-content')?.textContent ?? ''

function tableNames(): string[] {
  return screen
    .getAllByRole<HTMLInputElement>('textbox', { name: 'Table name' })
    .map((input) => input.value)
}

describe('SchemaStudio', () => {
  beforeAll(installLayoutMocks)

  beforeEach(() => {
    schemaStore.setState({
      schema: EMPTY_SCHEMA,
      positions: {},
      sql: '',
      parseError: null,
      warnings: [],
      flash: null,
    })
  })

  it('starts empty and loads the example as five table cards', async () => {
    render(<SchemaStudio />)
    expect(screen.getByRole('heading', { name: 'No tables yet' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Load example' }))

    expect(await screen.findAllByRole('textbox', { name: 'Table name' })).toHaveLength(5)
    expect(tableNames()).toEqual(['customers', 'products', 'orders', 'order_items', 'reviews'])
    expect(screen.queryByRole('heading', { name: 'No tables yet' })).toBeNull()
  })

  it('changing a column on a card updates its CREATE TABLE live (roadmap "Done when")', async () => {
    render(<SchemaStudio />)
    fireEvent.click(screen.getByRole('button', { name: 'Load example' }))
    await screen.findAllByRole('textbox', { name: 'Table name' })

    // Open the customers.full_name column and change its type.
    fireEvent.click(screen.getByRole('button', { name: /full_name/ }))
    const editor = screen.getByRole('group', { name: 'Edit column full_name' })
    fireEvent.change(within(editor).getByRole('combobox', { name: 'Type' }), {
      target: { value: 'text' },
    })

    expect(schemaStore.getState().sql).toContain('  full_name TEXT NOT NULL,')
    expect(editorText()).toContain('full_name TEXT NOT NULL,')
  })

  it('adds a table from the toolbar, and its SQL appears', async () => {
    render(<SchemaStudio />)
    fireEvent.click(screen.getByRole('button', { name: 'Add table' }))
    expect(await screen.findAllByRole('textbox', { name: 'Table name' })).toHaveLength(1)
    expect(editorText()).toContain('CREATE TABLE new_table (')
  })

  it('renaming a table on its card rewrites foreign keys in the SQL', async () => {
    render(<SchemaStudio />)
    fireEvent.click(screen.getByRole('button', { name: 'Load example' }))
    const [customers] = await screen.findAllByRole('textbox', { name: 'Table name' })
    if (!customers) throw new Error('missing card')

    fireEvent.change(customers, { target: { value: 'clients' } })

    expect(schemaStore.getState().sql).toContain('REFERENCES clients (id)')
    expect(schemaStore.getState().sql).not.toContain('REFERENCES customers')
  })
})
