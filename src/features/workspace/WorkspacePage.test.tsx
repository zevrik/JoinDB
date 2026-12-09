// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { makeAuthValue, signedIn } from '../../test/authTestUtils'
import { AuthContext } from '../auth/authContext'
import { WorkspacePage } from './WorkspacePage'

// The studios need layout APIs and workers that jsdom lacks; each is tested on its own.
vi.mock('../schema', () => ({ SchemaStudio: () => <p>schema studio</p> }))
vi.mock('../data', () => ({
  DataForge: ({ onOpenSchema }: { onOpenSchema: () => void }) => (
    <button type="button" onClick={onOpenSchema}>
      data forge
    </button>
  ),
}))
vi.mock('../theater', () => ({ QueryTheater: () => <p>query theater</p> }))
vi.mock('../compare', () => ({ CompareLab: () => <p>compare lab</p> }))
vi.mock('../optimizer', () => ({ OptimizerLab: () => <p>optimizer lab</p> }))

function renderPage(signOut = vi.fn(() => Promise.resolve())) {
  render(
    <AuthContext value={makeAuthValue({ state: signedIn(), signOut })}>
      <WorkspacePage />
    </AuthContext>,
  )
  return { signOut }
}

describe('WorkspacePage', () => {
  it('shows the signed-in user and loads the schema studio', async () => {
    renderPage()
    expect(screen.getByText('Ada Lovelace')).toBeTruthy()
    expect(await screen.findByText('schema studio')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Schema' }).getAttribute('aria-selected')).toBe('true')
  })

  it('switches between the Schema and Data tabs', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('tab', { name: 'Data' }))
    expect(screen.getByRole('tab', { name: 'Data' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tabpanel', { name: 'Data' })).toBeTruthy()

    // Data Forge can send the user back to the schema.
    fireEvent.click(await screen.findByRole('button', { name: 'data forge' }))
    expect(await screen.findByText('schema studio')).toBeTruthy()
  })

  it('opens the Query Theater', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('tab', { name: 'Queries' }))
    expect(screen.getByRole('tab', { name: 'Queries' }).getAttribute('aria-selected')).toBe('true')
    expect(await screen.findByText('query theater')).toBeTruthy()
  })

  it('opens Compare', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('tab', { name: 'Compare' }))
    expect(screen.getByRole('tab', { name: 'Compare' }).getAttribute('aria-selected')).toBe('true')
    expect(await screen.findByText('compare lab')).toBeTruthy()
  })

  it('opens Optimize', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('tab', { name: 'Optimize' }))
    expect(screen.getByRole('tab', { name: 'Optimize' }).getAttribute('aria-selected')).toBe('true')
    expect(await screen.findByText('optimizer lab')).toBeTruthy()
  })

  it('signs out', () => {
    const { signOut } = renderPage()
    fireEvent.click(screen.getByRole('button', { name: /sign out/i }))
    expect(signOut).toHaveBeenCalledOnce()
  })
})
