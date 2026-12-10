// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeAuthValue, signedIn } from '../../test/authTestUtils'
import { AuthContext } from '../auth/authContext'
import type { ProjectRouteStatus } from '../projects'
import { WorkspacePage } from './WorkspacePage'

// Tests set this to see the page while the project in the URL is opening or has failed.
const route = vi.hoisted(() => ({ status: { kind: 'ready' } as ProjectRouteStatus }))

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
vi.mock('../transactions', () => ({ TransactionsLab: () => <p>transactions lab</p> }))
vi.mock('../normalize', () => ({ NormalizeLab: () => <p>normalize lab</p> }))
vi.mock('../projects', () => ({
  ProjectMenu: () => <p>project menu</p>,
  ShareButton: () => <button type="button">Share</button>,
  // Opening the project in the URL is tested in projectRoutes.test.tsx.
  useProjectRoute: () => route.status,
  hasUnsavedChanges: async () => false,
  clearWorkspace: async () => {},
}))

afterEach(() => {
  route.status = { kind: 'ready' }
})

/** Shows the router's current URL and offers a Back button, as the browser would. */
function Browser() {
  const location = useLocation()
  const navigate = useNavigate()
  return (
    <>
      <output aria-label="URL">{location.pathname + location.search}</output>
      <button type="button" onClick={() => void navigate(-1)}>
        Back
      </button>
    </>
  )
}

function renderPage(path = '/', signOut = vi.fn(() => Promise.resolve())) {
  render(
    <AuthContext value={makeAuthValue({ state: signedIn(), signOut })}>
      <MemoryRouter initialEntries={[path]}>
        <WorkspacePage />
        <Browser />
      </MemoryRouter>
    </AuthContext>,
  )
  return { signOut }
}

const url = () => screen.getByRole('status', { name: 'URL' }).textContent
const selected = (name: string) =>
  screen.getByRole('tab', { name }).getAttribute('aria-selected') === 'true'

describe('WorkspacePage', () => {
  it('opens on the Schema tab with the project menu and account', async () => {
    renderPage()
    expect(await screen.findByText('schema studio')).toBeTruthy()
    expect(selected('Schema')).toBe(true)
    expect(screen.getByText('project menu')).toBeTruthy()
    // Sharing is switched off for now (lib/featureFlags.ts).
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Account: Ada Lovelace' })).toBeTruthy()
  })

  it.each([
    ['Data', 'data forge', '/?tab=data'],
    ['Queries', 'query theater', '/?tab=queries'],
    ['Compare', 'compare lab', '/?tab=compare'],
    ['Optimize', 'optimizer lab', '/?tab=optimize'],
    ['Transactions', 'transactions lab', '/?tab=transactions'],
    ['Normalize', 'normalize lab', '/?tab=normalize'],
  ])('opens %s and puts it in the URL', async (tab, content, path) => {
    renderPage()
    fireEvent.click(screen.getByRole('tab', { name: tab }))
    expect(selected(tab)).toBe(true)
    expect(await screen.findByText(content)).toBeTruthy()
    expect(screen.getByRole('tabpanel', { name: tab })).toBeTruthy()
    expect(url()).toBe(path)
  })

  it('opens the tab a link names, and Back returns to the previous one', async () => {
    renderPage('/?tab=compare')
    expect(await screen.findByText('compare lab')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Queries' }))
    expect(await screen.findByText('query theater')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByText('compare lab')).toBeTruthy()
    expect(selected('Compare')).toBe(true)
  })

  it('falls back to Schema for an unknown tab', async () => {
    renderPage('/?tab=nope')
    expect(await screen.findByText('schema studio')).toBeTruthy()
  })

  it('moves between tabs with the arrow keys and Alt + number', async () => {
    renderPage()
    const schema = screen.getByRole('tab', { name: 'Schema' })
    expect(schema.tabIndex).toBe(0)
    expect(screen.getByRole('tab', { name: 'Data' }).tabIndex).toBe(-1)

    fireEvent.keyDown(schema, { key: 'ArrowRight' })
    expect(selected('Data')).toBe(true)
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Data' }))
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'End' })
    expect(selected('Normalize')).toBe(true)
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'ArrowRight' })
    expect(selected('Schema')).toBe(true)

    fireEvent.keyDown(window, { key: '3', code: 'Digit3', altKey: true })
    expect(selected('Queries')).toBe(true)
    expect(await screen.findByText('query theater')).toBeTruthy()
  })

  it('shows tab numbers on a tap of Alt, and a number opens that tab', async () => {
    renderPage()
    const queries = screen.getByRole('tab', { name: 'Queries' })
    expect(queries.textContent).not.toContain('3')

    fireEvent.keyDown(window, { key: 'Alt', code: 'AltLeft', altKey: true })
    fireEvent.keyUp(window, { key: 'Alt', code: 'AltLeft' })
    expect(queries.textContent).toContain('3')

    fireEvent.keyDown(window, { key: '3', code: 'Digit3' })
    expect(selected('Queries')).toBe(true)
    await waitFor(() => expect(queries.textContent).not.toContain('3'))
  })

  it('puts the tab numbers away on Escape, without opening a tab', async () => {
    renderPage()
    fireEvent.keyDown(window, { key: 'Alt', code: 'AltLeft', altKey: true })
    fireEvent.keyUp(window, { key: 'Alt', code: 'AltLeft' })
    fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' })
    fireEvent.keyDown(window, { key: '2', code: 'Digit2' })
    expect(selected('Schema')).toBe(true)
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Data' }).textContent).not.toContain('2'),
    )
  })

  it('lets Data Forge send the user back to the schema', async () => {
    renderPage('/?tab=data')
    fireEvent.click(await screen.findByRole('button', { name: 'data forge' }))
    expect(await screen.findByText('schema studio')).toBeTruthy()
    expect(url()).toBe('/')
  })

  it('lists the keyboard shortcuts on ?, but not while typing', () => {
    renderPage()
    const field = document.createElement('input')
    document.body.append(field)
    fireEvent.keyDown(field, { key: '?' })
    expect(screen.queryByRole('dialog', { name: 'Keyboard shortcuts' })).toBeNull()
    field.remove()

    fireEvent.keyDown(document.body, { key: '?' })
    const dialog = screen.getByRole('dialog', { name: 'Keyboard shortcuts' })
    expect(within(dialog).getByRole('region', { name: 'Queries playback' })).toBeTruthy()
    expect(within(dialog).getByText('Alt+1–7')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Keyboard shortcuts' })).toBeNull()
  })

  it('opens the keyboard shortcuts from the account menu', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Account: Ada Lovelace' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Keyboard shortcuts/ }))
    expect(screen.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeTruthy()
  })

  it('waits while the project in the URL opens', () => {
    route.status = { kind: 'opening' }
    renderPage('/projects/p1')
    expect(screen.getByText('Opening your project…')).toBeTruthy()
    expect(screen.queryByRole('tab', { name: 'Schema' })).toBeNull()
  })

  it('says why a project cannot open, with a way back to the list', () => {
    route.status = { kind: 'error', message: 'That project no longer exists.' }
    renderPage('/projects/gone')
    expect(screen.getByRole('heading', { name: 'Cannot open this project' })).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toBe('That project no longer exists.')
    fireEvent.click(screen.getByRole('link', { name: 'Back to your projects' }))
    expect(url()).toBe('/projects')
  })

  it('signs out from the account menu', async () => {
    const { signOut } = renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Account: Ada Lovelace' }))
    const menu = screen.getByRole('menu', { name: 'Account: Ada Lovelace' })
    expect(within(menu).getByText('ada@example.com')).toBeTruthy()
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Sign out' }))
    await waitFor(() => expect(signOut).toHaveBeenCalledOnce())
  })
})
