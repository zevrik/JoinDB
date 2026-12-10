// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EXAMPLE_SCHEMA_SQL } from '../../engine/schema/exampleSchema'
import { decodeSnapshot } from '../../lib/projectSnapshot'
import { fakeStorage } from '../../test/fakeProjectsRepository'
import { compareStore } from '../compare'
import { dataStore } from '../data'
import { indexStore } from '../index-lab'
import { optimizerStore } from '../optimizer'
import { schemaStore } from '../schema'
import { theaterStore } from '../theater'
import { ProjectMenu } from './ProjectMenu'
import { projectStore } from './projectStore'
import { ShareButton } from './ShareButton'

vi.mock('../../lib/projectsRepository', () => import('../../test/fakeProjectsRepository'))

function resetWorkspace() {
  schemaStore.getState().replaceSchema({ tables: [] }, {})
  dataStore.setState({ seed: 5, rowCounts: {}, generators: {}, selectedTableId: null })
  indexStore.setState({ indexes: [] })
  theaterStore.setState(theaterStore.getInitialState())
  compareStore.setState(compareStore.getInitialState())
  optimizerStore.setState(optimizerStore.getInitialState())
  projectStore.setState(projectStore.getInitialState())
}

/** Shows where the menu sent the user, as the address bar would. */
function Address() {
  const location = useLocation()
  const fresh = (location.state as { fresh?: boolean } | null)?.fresh ? ' (fresh)' : ''
  return <span data-testid="url">{location.pathname + fresh}</span>
}

function renderHeader() {
  render(
    <MemoryRouter initialEntries={['/projects/new']}>
      <ProjectMenu uid="u1" />
      <ShareButton uid="u1" />
      <Address />
    </MemoryRouter>,
  )
}

function savedSnapshot(id: string) {
  const project = fakeStorage.projects.get(id)
  if (!project) throw new Error(`No project ${id}`)
  const decoded = decodeSnapshot(project.json)
  if (!decoded.ok) throw new Error(decoded.message)
  return decoded.snapshot
}

/** Waits for a save, share or open to finish: the first one loads the snapshot code. */
function settled() {
  return waitFor(() => expect(projectStore.getState().task).toBeNull())
}

const status = () => screen.getByRole('status').textContent

/** Opens the project menu from its name and picks an item. */
async function choose(item: string | RegExp) {
  fireEvent.click(screen.getByRole('button', { name: /^Project: / }))
  const menu = screen.getByRole('menu')
  await act(async () => {
    fireEvent.click(within(menu).getByRole('menuitem', { name: item }))
  })
  await settled()
}

describe('ProjectMenu', () => {
  beforeEach(() => {
    fakeStorage.reset()
    resetWorkspace()
  })

  afterEach(() => vi.restoreAllMocks())

  it('renames and saves the project, then saves changes to the same one', async () => {
    schemaStore.getState().loadSql(EXAMPLE_SCHEMA_SQL)
    renderHeader()
    // A click on the name edits it in place; Enter keeps it.
    fireEvent.click(screen.getByRole('button', { name: 'Rename project: Untitled project' }))
    const field = screen.getByRole('textbox', { name: 'Project name' })
    expect(document.activeElement).toBe(field)
    fireEvent.change(field, { target: { value: '  Shop  ' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(screen.queryByRole('textbox', { name: 'Project name' })).toBeNull()
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Rename project: Shop' }),
    )
    expect(screen.getByRole('button', { name: 'Project: Shop' })).toBeTruthy()

    await choose(/^Save/)
    expect(status()).toBe('Saved')
    const [id] = [...fakeStorage.projects.keys()]
    if (!id) throw new Error('nothing saved')
    expect(fakeStorage.projects.get(id)?.uid).toBe('u1')
    expect(savedSnapshot(id)).toMatchObject({ name: 'Shop', data: { seed: 5 } })
    // Only settings are stored: no generated rows.
    expect(fakeStorage.projects.get(id)?.json).not.toMatch(/"rows"/)

    // An edit shows up as not saved; Ctrl+S saves it to the same project.
    act(() => dataStore.getState().setSeed(99))
    await waitFor(() => expect(status()).toBe('Not saved'), { timeout: 3000 })
    await act(async () => {
      fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    })
    await settled()
    expect(fakeStorage.projects.size).toBe(1)
    expect(savedSnapshot(id).data.seed).toBe(99)
    expect(status()).toBe('Saved')

    expect(screen.queryByRole('button', { name: 'Not saved' })).toBeNull()
  })

  it('keeps the old name on Escape, and the new one on clicking away', () => {
    renderHeader()
    fireEvent.click(screen.getByRole('button', { name: 'Rename project: Untitled project' }))
    const field = screen.getByRole('textbox', { name: 'Project name' })
    fireEvent.change(field, { target: { value: 'Shop' } })
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(projectStore.getState().name).toBe('Untitled project')

    fireEvent.click(screen.getByRole('button', { name: 'Rename project: Untitled project' }))
    const again = screen.getByRole('textbox', { name: 'Project name' })
    expect((again as HTMLInputElement).value).toBe('Untitled project')
    fireEvent.change(again, { target: { value: 'Library' } })
    fireEvent.blur(again)
    expect(projectStore.getState().name).toBe('Library')
  })

  it('keeps Rename out of the menu: the name itself is the way to rename', () => {
    renderHeader()
    fireEvent.click(screen.getByRole('button', { name: /^Project: / }))
    expect(within(screen.getByRole('menu')).queryByRole('menuitem', { name: /Rename/ })).toBeNull()
  })

  it('saves from the "Not saved" chip, which is a button only while there is something to save', async () => {
    renderHeader()
    expect(screen.queryByRole('button', { name: 'Not saved' })).toBeNull()
    act(() => schemaStore.getState().loadSql('CREATE TABLE t (id INTEGER);'))
    const chip = await screen.findByRole('button', { name: 'Not saved' }, { timeout: 3000 })
    await act(async () => {
      fireEvent.click(chip)
    })
    await settled()
    expect(fakeStorage.projects.size).toBe(1)
    expect(status()).toBe('Saved')
  })

  it('goes to a fresh new project, or to the projects dashboard, from the menu', async () => {
    renderHeader()
    const url = () => screen.getByTestId('url').textContent
    await choose('New project')
    // The workspace route reads the fresh request and asks before replacing unsaved work.
    expect(url()).toBe('/projects/new (fresh)')
    await choose('All projects')
    expect(url()).toBe('/projects')
  })

  it('navigates the menu with the keyboard and closes it with Escape', async () => {
    renderHeader()
    const trigger = screen.getByRole('button', { name: /^Project: / })
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    const menu = screen.getByRole('menu')
    expect(document.activeElement).toBe(within(menu).getByRole('menuitem', { name: /^Save/ }))
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(document.activeElement?.textContent).toBe('New project')
    fireEvent.keyDown(menu, { key: 'End' })
    expect(document.activeElement?.textContent).toBe('All projects')
    fireEvent.keyDown(menu, { key: 'Escape' })
    expect(document.activeElement).toBe(trigger)
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
  })

  it("saves the project and shares it under the project's own id, which never changes", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    schemaStore.getState().loadSql('CREATE TABLE t (id INTEGER);')
    renderHeader()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share' }))
    })
    await settled()
    const id = projectStore.getState().projectId
    expect(id).not.toBeNull()
    expect(status()).toBe('Saved')
    expect(fakeStorage.shared.get(id ?? '')?.ownerUid).toBe('u1')
    const dialog = screen.getByRole('dialog', { name: 'Share link' })
    const link = within(dialog).getByRole<HTMLInputElement>('textbox', { name: 'Share link' }).value
    expect(link).toMatch(new RegExp(`/share/${id}$`))
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Copy link' }))
    })
    expect(writeText).toHaveBeenCalledWith(link)
    expect(within(dialog).getByRole('button', { name: 'Copied' })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()

    // After more edits, sharing again saves them and updates the same link.
    act(() => dataStore.getState().setSeed(42))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share' }))
    })
    await settled()
    expect(projectStore.getState().projectId).toBe(id)
    expect(fakeStorage.projects.size).toBe(1)
    expect(fakeStorage.shared.size).toBe(1)
    expect(fakeStorage.shared.get(id ?? '')?.json).toMatch(/"seed":42/)
  })

  it('says how to fix a share the database refuses, and keeps the saved project', async () => {
    const repository = await import('../../test/fakeProjectsRepository')
    vi.spyOn(repository.getProjectsRepository(), 'share').mockRejectedValue(
      new repository.ProjectsError('denied', 'You do not have access to this.'),
    )
    renderHeader()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share' }))
    })
    await settled()
    expect(screen.getByText(/Publish the latest firestore\.rules/)).toBeTruthy()
    expect(projectStore.getState().projectId).not.toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows why a save failed', async () => {
    const repository = await import('../../test/fakeProjectsRepository')
    vi.spyOn(repository.getProjectsRepository(), 'save').mockRejectedValue(
      new repository.ProjectsError('denied', 'You do not have access to this.'),
    )
    renderHeader()
    await choose(/^Save/)
    // The message hangs under the save state until it is dismissed.
    expect(screen.getByText('Could not save: You do not have access to this.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss message' }))
    expect(screen.queryByText(/Could not save/)).toBeNull()
  })
})
