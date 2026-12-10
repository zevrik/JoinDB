// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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

function renderHeader() {
  render(
    <>
      <ProjectMenu uid="u1" />
      <ShareButton uid="u1" />
    </>,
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

async function openProjectsDialog() {
  await choose('Open project…')
  return screen.findByRole('dialog', { name: 'Projects' })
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

    // An edit shows up as unsaved, with a Save button right there.
    act(() => dataStore.getState().setSeed(99))
    await waitFor(() => expect(status()).toBe('Unsaved changes'), { timeout: 3000 })
    await act(async () => {
      fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    })
    await settled()
    expect(fakeStorage.projects.size).toBe(1)
    expect(savedSnapshot(id).data.seed).toBe(99)
    expect(status()).toBe('Saved')
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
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

  it('saves from the Save button next to the status', async () => {
    renderHeader()
    act(() => schemaStore.getState().loadSql('CREATE TABLE t (id INTEGER);'))
    const save = await screen.findByRole('button', { name: 'Save' }, { timeout: 3000 })
    await act(async () => {
      fireEvent.click(save)
    })
    await settled()
    expect(fakeStorage.projects.size).toBe(1)
  })

  it('opens a saved project, asking first when the open one has unsaved changes', async () => {
    schemaStore.getState().loadSql('CREATE TABLE first_one (id INTEGER PRIMARY KEY);')
    renderHeader()
    await choose(/^Save/)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)

    // Start over with a new project, which has unsaved work once a table is added.
    await choose('New project')
    await waitFor(() => expect(schemaStore.getState().schema.tables).toEqual([]))
    expect(confirm).not.toHaveBeenCalled()
    act(() => schemaStore.getState().loadSql('CREATE TABLE second_one (id INTEGER);'))

    const dialog = await openProjectsDialog()
    const item = await within(dialog).findByRole('listitem', { name: 'Untitled project' })
    await act(async () => {
      fireEvent.click(within(item).getByRole('button', { name: 'Open' }))
    })
    await waitFor(() =>
      expect(schemaStore.getState().schema.tables.map((table) => table.name)).toEqual([
        'first_one',
      ]),
    )
    expect(confirm).toHaveBeenCalledOnce()
    expect(projectStore.getState().projectId).toBe([...fakeStorage.projects.keys()][0])
  })

  it('keeps the open project when the user declines to replace it', async () => {
    fakeStorage.projects.set('other', {
      uid: 'u1',
      json: JSON.stringify({
        version: 1,
        name: 'Other',
        schema: { tables: [] },
        data: { seed: 1, rowCounts: {}, generators: {} },
      }),
      updatedAt: new Date(),
    })
    schemaStore.getState().loadSql('CREATE TABLE mine (id INTEGER);')
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    renderHeader()
    const dialog = await openProjectsDialog()
    const item = await within(dialog).findByRole('listitem', { name: 'Other' })
    await act(async () => {
      fireEvent.click(within(item).getByRole('button', { name: 'Open' }))
    })
    expect(schemaStore.getState().schema.tables.map((table) => table.name)).toEqual(['mine'])
  })

  it('deletes a project after confirming', async () => {
    renderHeader()
    await choose(/^Save/)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const dialog = await openProjectsDialog()
    const item = await within(dialog).findByRole('listitem', { name: 'Untitled project' })
    await act(async () => {
      fireEvent.click(within(item).getByRole('button', { name: 'Delete Untitled project' }))
    })
    expect(await within(dialog).findByText(/No saved projects yet/)).toBeTruthy()
    expect(fakeStorage.projects.size).toBe(0)
    expect(projectStore.getState().projectId).toBeNull()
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
    expect(document.activeElement?.textContent).toBe('Open project…')
    fireEvent.keyDown(menu, { key: 'Escape' })
    expect(document.activeElement).toBe(trigger)
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
  })

  it('shares a link that can be copied', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderHeader()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share' }))
    })
    await settled()
    const dialog = screen.getByRole('dialog', { name: 'Share link' })
    const link = within(dialog).getByRole<HTMLInputElement>('textbox', { name: 'Share link' }).value
    expect(link).toMatch(/\/share\/Share\d{7}$/)
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Copy link' }))
    })
    expect(writeText).toHaveBeenCalledWith(link)
    expect(within(dialog).getByRole('button', { name: 'Copied' })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows why a save failed', async () => {
    const repository = await import('../../test/fakeProjectsRepository')
    vi.spyOn(repository.getProjectsRepository(), 'save').mockRejectedValue(
      new repository.ProjectsError('denied', 'You do not have access to this.'),
    )
    renderHeader()
    await choose(/^Save/)
    expect(status()).toBe('Could not save: You do not have access to this.')
  })
})
