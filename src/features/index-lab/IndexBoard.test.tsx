// @vitest-environment jsdom
import { createEvent, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { IndexBoard, type BoardTable } from './IndexBoard'

const tables: BoardTable[] = [
  {
    id: 't1',
    name: 'orders',
    columns: [
      { id: 'c1', name: 'id', dataType: 'INTEGER' },
      { id: 'c2', name: 'status', dataType: 'VARCHAR(20)' },
    ],
  },
]

/** jsdom has no DataTransfer; this keeps what was set, like a real drag does. */
function dataTransfer() {
  const data = new Map<string, string>()
  return {
    get types() {
      return [...data.keys()]
    },
    setData: (type: string, value: string) => data.set(type, value),
    getData: (type: string) => data.get(type) ?? '',
    dropEffect: 'none',
    effectAllowed: 'all',
  }
}

function renderBoard(props: Partial<Parameters<typeof IndexBoard>[0]> = {}) {
  const onAdd = vi.fn()
  const onRemove = vi.fn()
  render(
    <IndexBoard
      tables={tables}
      indexes={[]}
      used={[]}
      onAdd={onAdd}
      onRemove={onRemove}
      {...props}
    />,
  )
  return { onAdd, onRemove }
}

describe('IndexBoard', () => {
  it('adds an index when the chip is dropped on a column', () => {
    const { onAdd } = renderBoard()
    const transfer = dataTransfer()
    fireEvent.dragStart(screen.getByText('+ Index'), { dataTransfer: transfer })

    const column = screen.getByText('status').closest('li')
    if (!column) throw new Error('no column row')
    const over = createEvent.dragOver(column, { dataTransfer: transfer })
    fireEvent(column, over)
    expect(over.defaultPrevented).toBe(true)
    expect(column.getAttribute('data-drop-target')).toBe('true')

    fireEvent.drop(column, { dataTransfer: transfer })
    expect(onAdd).toHaveBeenCalledWith({ tableId: 't1', columnId: 'c2' })
    expect(column.getAttribute('data-drop-target')).toBeNull()
  })

  it('ignores drops that are not the index chip', () => {
    const { onAdd } = renderBoard()
    const column = screen.getByText('status').closest('li')
    if (!column) throw new Error('no column row')
    fireEvent.drop(column, { dataTransfer: dataTransfer() })
    expect(onAdd).not.toHaveBeenCalled()
  })

  it('adds and removes with buttons, and says whether the plan uses each index', () => {
    const { onAdd, onRemove } = renderBoard({
      indexes: [
        { tableId: 't1', columnId: 'c1' },
        { tableId: 't1', columnId: 'c2' },
      ],
      used: [{ tableId: 't1', columnId: 'c2' }],
    })
    expect(screen.getByText('used')).toBeTruthy()
    expect(screen.getByText('unused')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remove index on orders.id' }))
    expect(onRemove).toHaveBeenCalledWith({ tableId: 't1', columnId: 'c1' })
    expect(onAdd).not.toHaveBeenCalled()
  })

  it('asks for a query run when there are no tables yet', () => {
    renderBoard({ tables: [] })
    expect(screen.getByText('Run a query to index its tables.')).toBeTruthy()
  })
})
