// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { EMPTY_SCHEMA } from '../../engine/schema/types'
import { installLayoutMocks } from '../../test/layoutMocks'
import { PANEL_LAYOUT_STORAGE_KEY } from './sqlPanelLayout'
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
    window.localStorage.clear()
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

  describe('SQL panel', () => {
    afterEach(() => vi.restoreAllMocks())

    const savedLayout = () =>
      JSON.parse(window.localStorage.getItem(PANEL_LAYOUT_STORAGE_KEY) ?? '{}')
    const slot = () => screen.getByRole('region', { name: 'SQL' }).closest('[data-open]')

    it('slides away and back, handing focus to the button that undoes it', () => {
      render(<SchemaStudio />)
      fireEvent.click(screen.getByRole('button', { name: 'Hide SQL panel' }))

      expect(slot()?.getAttribute('data-open')).toBe('false')
      expect(slot()?.hasAttribute('inert')).toBe(true)
      expect(screen.queryByRole('separator', { name: 'Resize SQL panel' })).toBeNull()
      const show = screen.getByRole('button', { name: 'Show SQL panel' })
      expect(document.activeElement).toBe(show)

      fireEvent.click(show)

      expect(slot()?.getAttribute('data-open')).toBe('true')
      expect(slot()?.hasAttribute('inert')).toBe(false)
      expect(screen.queryByRole('button', { name: 'Show SQL panel' })).toBeNull()
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Hide SQL panel' }))
    })

    it('remembers whether it was open', () => {
      const { unmount } = render(<SchemaStudio />)
      fireEvent.click(screen.getByRole('button', { name: 'Hide SQL panel' }))
      expect(savedLayout()).toMatchObject({ open: false })
      unmount()

      render(<SchemaStudio />)
      expect(screen.getByRole('button', { name: 'Show SQL panel' })).toBeTruthy()
    })

    it('resizes from the keyboard and resets on double-click', () => {
      window.localStorage.setItem(PANEL_LAYOUT_STORAGE_KEY, '{"open":true,"width":440}')
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
        new DOMRect(0, 0, 1200, 800),
      )
      render(<SchemaStudio />)
      const divider = screen.getByRole('separator', { name: 'Resize SQL panel' })
      expect(divider.getAttribute('aria-valuenow')).toBe('440')
      expect(divider.getAttribute('aria-valuemax')).toBe('880')

      fireEvent.keyDown(divider, { key: 'ArrowLeft' })
      expect(divider.getAttribute('aria-valuenow')).toBe('464')
      fireEvent.keyDown(divider, { key: 'ArrowRight' })
      fireEvent.keyDown(divider, { key: 'ArrowRight' })
      expect(divider.getAttribute('aria-valuenow')).toBe('416')
      fireEvent.keyDown(divider, { key: 'Home' })
      expect(divider.getAttribute('aria-valuenow')).toBe('380')
      fireEvent.keyDown(divider, { key: 'End' })
      expect(divider.getAttribute('aria-valuenow')).toBe('880')
      expect(savedLayout()).toMatchObject({ width: 880 })

      fireEvent.doubleClick(divider)
      // 38% of a 1200px studio.
      expect(divider.getAttribute('aria-valuenow')).toBe('456')
      expect(savedLayout()).toMatchObject({ width: null })
    })
  })
})
