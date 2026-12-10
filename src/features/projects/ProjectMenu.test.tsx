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

async function click(name: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
  })
  await settled()
}

async function openProjectsDialog() {
  await click('Projects')
  return screen.findByRole('dialog', { name: 'Projects' })
}

describe('ProjectMenu', () => {
  beforeEach(() => {
    fakeStorage.reset()
    resetWorkspace()
  })

  afterEach(() => vi.restoreAllMocks())

  it('saves the workspace under the user, then saves changes to the same project', async () => {
    schemaStore.getState().loadSql(EXAMPLE_SCHEMA_SQL)
    render(<ProjectMenu uid="u1" />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Project name' }), {
      target: { value: 'Shop' },
    })
    await click('Save')
    expect(screen.getByRole('status').textContent).toBe('Saved')
    const [id] = [...fakeStorage.projects.keys()]
    if (!id) throw new Error('nothing saved')
    expect(fakeStorage.projects.get(id)?.uid).toBe('u1')
    expect(savedSnapshot(id)).toMatchObject({ name: 'Shop', data: { seed: 5 } })
    // Only settings are stored: no generated rows.
    expect(fakeStorage.projects.get(id)?.json).not.toMatch(/"rows"/)

    act(() => dataStore.getState().setSeed(99))
    await act(async () => {
      fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    })
    await settled()
    expect(fakeStorage.projects.size).toBe(1)
    expect(savedSnapshot(id).data.seed).toBe(99)
  })

  it('opens a saved project, asking first when the open one has unsaved changes', async () => {
    schemaStore.getState().loadSql('CREATE TABLE first_one (id INTEGER PRIMARY KEY);')
    render(<ProjectMenu uid="u1" />)
    await click('Save')
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)

    // Start over with a new project, which has unsaved work once a table is added.
    let dialog = await openProjectsDialog()
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'New project' }))
    })
    await waitFor(() => expect(schemaStore.getState().schema.tables).toEqual([]))
    expect(confirm).not.toHaveBeenCalled()
    act(() => schemaStore.getState().loadSql('CREATE TABLE second_one (id INTEGER);'))

    dialog = await openProjectsDialog()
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
    render(<ProjectMenu uid="u1" />)
    const dialog = await openProjectsDialog()
    const item = await within(dialog).findByRole('listitem', { name: 'Other' })
    await act(async () => {
      fireEvent.click(within(item).getByRole('button', { name: 'Open' }))
    })
    expect(schemaStore.getState().schema.tables.map((table) => table.name)).toEqual(['mine'])
  })

  it('deletes a project after confirming', async () => {
    render(<ProjectMenu uid="u1" />)
    await click('Save')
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

  it('shares a link that can be copied', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(<ProjectMenu uid="u1" />)
    await click('Share')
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
    render(<ProjectMenu uid="u1" />)
    await click('Save')
    expect(screen.getByRole('status').textContent).toBe(
      'Could not save: You do not have access to this.',
    )
  })
})
