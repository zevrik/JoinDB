// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeAuthValue, signedIn } from '../../test/authTestUtils'
import { AuthContext } from '../auth/authContext'
import { DashboardPage } from './DashboardPage'

// The list itself (links, delete, new project) is tested in projectRoutes.test.tsx.
const workspace = vi.hoisted(() => ({
  unsaved: false,
  clearWorkspace: vi.fn(async () => {}),
}))
vi.mock('../projects', () => ({
  ProjectList: ({ uid }: { uid: string }) => <p>projects of {uid}</p>,
  hasUnsavedChanges: async () => workspace.unsaved,
  clearWorkspace: workspace.clearWorkspace,
}))

afterEach(() => {
  workspace.unsaved = false
  workspace.clearWorkspace.mockClear()
  vi.restoreAllMocks()
})

function renderDashboard() {
  const signOut = vi.fn(() => Promise.resolve())
  render(
    <AuthContext value={makeAuthValue({ state: signedIn(), signOut })}>
      <MemoryRouter initialEntries={['/projects']}>
        <DashboardPage />
      </MemoryRouter>
    </AuthContext>,
  )
  return { signOut }
}

describe('DashboardPage', () => {
  it("lists the signed-in user's projects under the brand", () => {
    renderDashboard()
    expect(screen.getByText('projects of user-1')).toBeTruthy()
    const brand = screen.getByRole('link', { name: 'JoinDB: your projects' })
    expect(brand.getAttribute('href')).toBe('/projects')
  })

  it('signs out from the account menu, and empties the workspace for the next person', async () => {
    const { signOut } = renderDashboard()
    fireEvent.click(screen.getByRole('button', { name: 'Account: Ada Lovelace' }))
    const menu = screen.getByRole('menu', { name: 'Account: Ada Lovelace' })
    expect(within(menu).queryByRole('menuitem', { name: /Keyboard shortcuts/ })).toBeNull()
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Sign out' }))
    await waitFor(() => expect(workspace.clearWorkspace).toHaveBeenCalledOnce())
    expect(signOut).toHaveBeenCalledOnce()
  })

  it('asks before signing out over unsaved work, and stays when told to', async () => {
    workspace.unsaved = true
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { signOut } = renderDashboard()
    fireEvent.click(screen.getByRole('button', { name: 'Account: Ada Lovelace' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }))
    await waitFor(() => expect(confirm).toHaveBeenCalledOnce())
    expect(signOut).not.toHaveBeenCalled()
  })

  it('switches the theme from the header, and from the account menu', () => {
    renderDashboard()
    fireEvent.click(screen.getByRole('button', { name: 'Switch to light theme' }))
    expect(document.documentElement.dataset.theme).toBe('light')
    fireEvent.click(screen.getByRole('button', { name: 'Account: Ada Lovelace' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Switch to dark theme' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(screen.getByRole('button', { name: 'Switch to light theme' })).toBeTruthy()
  })
})
