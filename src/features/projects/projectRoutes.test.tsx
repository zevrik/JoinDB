// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ROUTES } from '../../lib/routes'
import { fakeStorage } from '../../test/fakeProjectsRepository'
import { compareStore } from '../compare'
import { dataStore } from '../data'
import { indexStore } from '../index-lab'
import { optimizerStore } from '../optimizer'
import { schemaStore } from '../schema'
import { theaterStore } from '../theater'
import { saveProject } from './projectActions'
import { ProjectList } from './ProjectList'
import { projectStore } from './projectStore'
import { useProjectRoute } from './useProjectRoute'

vi.mock('../../lib/projectsRepository', () => import('../../test/fakeProjectsRepository'))

/** What a page refresh does to the app: every store starts over. */
function resetWorkspace() {
  schemaStore.getState().replaceSchema({ tables: [] }, {})
  dataStore.setState({ seed: 5, rowCounts: {}, generators: {}, selectedTableId: null })
  indexStore.setState({ indexes: [] })
  theaterStore.setState(theaterStore.getInitialState())
  compareStore.setState(compareStore.getInitialState())
  optimizerStore.setState(optimizerStore.getInitialState())
  projectStore.setState(projectStore.getInitialState())
}

function Address() {
  const location = useLocation()
  return <span data-testid="url">{location.pathname + location.search}</span>
}

function Workspace() {
  const status = useProjectRoute('u1')
  return <span data-testid="route">{status.kind === 'error' ? status.message : status.kind}</span>
}

function renderAt(entry: string | { pathname: string; state: unknown }) {
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path={ROUTES.projects} element={<ProjectList uid="u1" />} />
        <Route path={ROUTES.project} element={<Workspace />} />
      </Routes>
      <Address />
    </MemoryRouter>,
  )
}

const url = () => screen.getByTestId('url').textContent
const route = () => screen.getByTestId('route').textContent
const tables = () => schemaStore.getState().schema.tables.map((table) => table.name)

async function saveWith(sql: string): Promise<string> {
  act(() => schemaStore.getState().loadSql(sql))
  await act(() => saveProject('u1'))
  const id = projectStore.getState().projectId
  if (!id) throw new Error('not saved')
  return id
}

beforeEach(() => {
  fakeStorage.reset()
  resetWorkspace()
})

afterEach(() => vi.restoreAllMocks())

describe('the project in the URL', () => {
  it('opens again after a refresh, on the same tab', async () => {
    const id = await saveWith('CREATE TABLE shop_items (id INTEGER PRIMARY KEY);')
    resetWorkspace()

    renderAt(`/projects/${id}?tab=data`)
    expect(route()).toBe('opening')
    await waitFor(() => expect(route()).toBe('ready'))
    expect(tables()).toEqual(['shop_items'])
    expect(url()).toBe(`/projects/${id}?tab=data`)
  })

  it('moves from /projects/new to the project’s own URL on the first save', async () => {
    renderAt('/projects/new?tab=data')
    expect(route()).toBe('ready')
    const id = await saveWith('CREATE TABLE fresh_one (id INTEGER);')
    await waitFor(() => expect(url()).toBe(`/projects/${id}?tab=data`))
    expect(route()).toBe('ready')
  })

  it('says why a project cannot be opened', async () => {
    renderAt('/projects/gone')
    await waitFor(() => expect(route()).toBe('Could not open: That project no longer exists.'))
  })

  it('asks before a new project replaces unsaved work, and keeps it when declined', async () => {
    const id = await saveWith('CREATE TABLE mine (id INTEGER);')
    act(() =>
      schemaStore
        .getState()
        .loadSql('CREATE TABLE mine (id INTEGER);\nCREATE TABLE more (id INTEGER);'),
    )
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)

    renderAt({ pathname: ROUTES.newProject, state: { fresh: true } })
    await waitFor(() => expect(url()).toBe(`/projects/${id}`))
    expect(confirm).toHaveBeenCalledOnce()
    expect(tables()).toEqual(['mine', 'more'])
  })

  it('starts an empty project when the user agrees', async () => {
    await saveWith('CREATE TABLE mine (id INTEGER);')
    act(() => schemaStore.getState().loadSql('CREATE TABLE other (id INTEGER);'))
    vi.spyOn(window, 'confirm').mockReturnValue(true)

    renderAt({ pathname: ROUTES.newProject, state: { fresh: true } })
    await waitFor(() => expect(tables()).toEqual([]))
    expect(url()).toBe(ROUTES.newProject)
    expect(projectStore.getState().projectId).toBeNull()
  })
})

describe('ProjectList', () => {
  it('links each saved project to its own URL', async () => {
    const id = await saveWith('CREATE TABLE shop_items (id INTEGER);')
    renderAt(ROUTES.projects)
    const card = await screen.findByRole('listitem', { name: 'Untitled project' })
    expect(within(card).getByText('Open now')).toBeTruthy()
    const link = within(card).getByRole('link', { name: 'Untitled project' })
    expect(link.getAttribute('href')).toBe(`/projects/${id}`)

    fireEvent.click(link)
    expect(url()).toBe(`/projects/${id}`)
    expect(route()).toBe('ready')
  })

  it('deletes a project after confirming', async () => {
    await saveWith('CREATE TABLE shop_items (id INTEGER);')
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderAt(ROUTES.projects)
    const card = await screen.findByRole('listitem', { name: 'Untitled project' })
    await act(async () => {
      fireEvent.click(within(card).getByRole('button', { name: 'Delete Untitled project' }))
    })
    expect(await screen.findByText(/No saved projects yet/)).toBeTruthy()
    expect(fakeStorage.projects.size).toBe(0)
    expect(projectStore.getState().projectId).toBeNull()
  })

  it('starts a new project from the dashboard', async () => {
    renderAt(ROUTES.projects)
    expect(await screen.findByText(/No saved projects yet/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /New project/ }))
    await waitFor(() => expect(url()).toBe(ROUTES.newProject))
    expect(route()).toBe('ready')
  })
})
