// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Column } from '../../engine/schema/types'
import { ColumnEditor, type ForeignKeyOption } from './ColumnEditor'

const COLUMN: Column = {
  id: 'c1',
  name: 'customer_id',
  dataType: 'INTEGER',
  primaryKey: false,
  unique: false,
  notNull: true,
  defaultValue: null,
  references: null,
}

const OPTIONS: ForeignKeyOption[] = [
  { ref: { table: 'customers', column: 'id' }, label: 'customers.id' },
  { ref: { table: 'orders', column: 'id' }, label: 'orders.id' },
]

function setup(column: Column = COLUMN) {
  const handlers = { onChange: vi.fn(), onRemove: vi.fn(), onClose: vi.fn() }
  render(<ColumnEditor column={column} foreignKeyOptions={OPTIONS} {...handlers} />)
  return handlers
}

describe('ColumnEditor', () => {
  it('shows the column as it is', () => {
    setup()
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' }).value).toBe(
      'customer_id',
    )
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Not null' }).checked).toBe(true)
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'References' }).value).toBe('')
  })

  it('renames the column', () => {
    const { onChange } = setup()
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
      target: { value: 'buyer_id' },
    })
    expect(onChange).toHaveBeenCalledWith({ name: 'buyer_id' })
  })

  it('upper-cases the type', () => {
    const { onChange } = setup()
    fireEvent.change(screen.getByRole('combobox', { name: 'Type' }), {
      target: { value: 'varchar(80)' },
    })
    expect(onChange).toHaveBeenCalledWith({ dataType: 'VARCHAR(80)' })
  })

  it('toggles constraints', () => {
    const { onChange } = setup()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Primary key' }))
    expect(onChange).toHaveBeenCalledWith({ primaryKey: true })
  })

  it('clears the default when the field is emptied', () => {
    const { onChange } = setup({ ...COLUMN, defaultValue: '0' })
    fireEvent.change(screen.getByRole('textbox', { name: 'Default' }), { target: { value: '' } })
    expect(onChange).toHaveBeenCalledWith({ defaultValue: null })
  })

  it('sets and removes a foreign key', () => {
    const { onChange } = setup()
    const select = screen.getByRole('combobox', { name: 'References' })
    fireEvent.change(select, { target: { value: JSON.stringify(['customers', 'id']) } })
    expect(onChange).toHaveBeenLastCalledWith({ references: { table: 'customers', column: 'id' } })
    fireEvent.change(select, { target: { value: '' } })
    expect(onChange).toHaveBeenLastCalledWith({ references: null })
  })

  it('deletes the column and closes the editor', () => {
    const { onRemove, onClose } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Delete column' }))
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(onRemove).toHaveBeenCalledOnce()
    expect(onClose).toHaveBeenCalledOnce()
  })
})
