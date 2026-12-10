// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SNAPSHOT_LIMITS } from '../../lib/projectSnapshot'
import { RenameDialog } from './RenameDialog'

const nameBox = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' })

describe('RenameDialog', () => {
  it('counts characters against the limit and describes the field with the count', () => {
    render(<RenameDialog name="Shop" onRename={vi.fn()} onClose={vi.fn()} />)
    const count = screen.getByText(`4 / ${SNAPSHOT_LIMITS.name} characters`)
    expect(nameBox().getAttribute('aria-describedby')).toBe(count.id)
    expect(count.hasAttribute('data-near-limit')).toBe(false)

    fireEvent.change(nameBox(), { target: { value: 'x'.repeat(SNAPSHOT_LIMITS.name - 5) } })

    const near = screen.getByText(
      `${SNAPSHOT_LIMITS.name - 5} / ${SNAPSHOT_LIMITS.name} characters`,
    )
    expect(near.hasAttribute('data-near-limit')).toBe(true)
  })

  it('renames with the trimmed name and closes', () => {
    const onRename = vi.fn()
    const onClose = vi.fn()
    render(<RenameDialog name="Shop" onRename={onRename} onClose={onClose} />)

    fireEvent.change(nameBox(), { target: { value: '  Store  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }))

    expect(onRename).toHaveBeenCalledWith('Store')
    expect(onClose).toHaveBeenCalled()
  })
})
