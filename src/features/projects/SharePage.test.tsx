// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { generateDataset } from '../../engine/data/generateDataset'
import type { DataConfig } from '../../engine/data/types'
import { EXAMPLE_SCHEMA_SQL } from '../../engine/schema/exampleSchema'
import type { Schema } from '../../engine/schema/types'
import { fakeStorage } from '../../test/fakeProjectsRepository'
import { installLayoutMocks } from '../../test/layoutMocks'
import { runDataJob } from '../../workers/runDataJob'
import { AuthContext, type AuthContextValue, type AuthState } from '../auth/authContext'
import { compareStore } from '../compare'
import { dataStore } from '../data'
import { indexStore } from '../index-lab'
import { optimizerStore } from '../optimizer'
import { schemaStore } from '../schema'
import { theaterStore } from '../theater'
import { projectStore } from './projectStore'
import { ShareButton } from './ShareButton'
import { SharePage } from './SharePage'

vi.mock('../../lib/projectsRepository', () => import('../../test/fakeProjectsRepository'))
// jsdom has no Web Workers: generate the preview in-process with the real data job.
vi.mock('../../workers/dataWorkerClient', async () => {
  const { JobError } = await import('../../workers/jobClient')
  return {
    createDataWorkerClient: () => ({
      run: (schema: Schema, config: DataConfig, previewRows: number) => {
        const response = runDataJob({ id: 1, schema, config, previewRows })
        return response.ok
          ? Promise.resolve(response.result)
          : Promise.reject(new JobError(response.message))
      },
      dispose: () => {},
    }),
  }
})

const THEATER_SQL = 'SELECT full_name FROM customers WHERE id < 4'

function fillWorkspace() {
  schemaStore.getState().loadSql(EXAMPLE_SCHEMA_SQL)
  const { schema } = schemaStore.getState()
  dataStore.getState().setSeed(777)
  dataStore.getState().setRowCounts(
    schema.tables.map((table) => table.id),
    12,
  )
  theaterStore.getState().setSql(THEATER_SQL)
  compareStore.getState().setQueries([
    { slot: 1, sql: 'SELECT COUNT(*) FROM orders' },
    { slot: 2, sql: 'SELECT COUNT(*) FROM products' },
  ])
  projectStore.getState().setName('Shop demo')
}

function resetWorkspace() {
  schemaStore.getState().replaceSchema({ tables: [] }, {})
  dataStore.setState({ seed: 1, rowCounts: {}, generators: {}, selectedTableId: null })
  indexStore.setState({ indexes: [] })
  theaterStore.setState(theaterStore.getInitialState())
  compareStore.setState(compareStore.getInitialState())
  optimizerStore.setState(optimizerStore.getInitialState())
  projectStore.setState(projectStore.getInitialState())
}

function auth(state: AuthState): AuthContextValue {
  return {
    state,
    configured: true,
    missingConfig: [],
    signInWith: async () => {},
    signOut: async () => {},
  }
}

const SIGNED_OUT = auth({ status: 'signed-out' })
const SIGNED_IN = auth({
  status: 'signed-in',
  user: { uid: 'reader', displayName: 'Reader', email: null, photoURL: null },
})

function openShareLink(path: string, value: AuthContextValue) {
  return render(
    <AuthContext value={value}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/share/:id" element={<SharePage />} />
          <Route path="/sign-in" element={<p>sign-in page</p>} />
          <Route path="/" element={<p>workspace</p>} />
        </Routes>
      </MemoryRouter>
    </AuthContext>,
  )
}

/** Shares the filled workspace from the header menu and returns the link's path. */
async function shareFromMenu(): Promise<string> {
  render(<ShareButton uid="owner" />)
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Share' }))
  })
  const dialog = await screen.findByRole('dialog', { name: 'Share link' })
  const url = within(dialog).getByRole<HTMLInputElement>('textbox', { name: 'Share link' }).value
  cleanup()
  return new URL(url).pathname
}

describe('share links', () => {
  beforeAll(installLayoutMocks)

  beforeEach(() => {
    fakeStorage.reset()
    resetWorkspace()
  })

  afterEach(() => vi.restoreAllMocks())

  it('opens signed out, in a fresh workspace, with the same schema, data and queries', async () => {
    fillWorkspace()
    const { schema } = schemaStore.getState()
    const { seed, rowCounts, generators } = dataStore.getState()
    const { dataset } = generateDataset(schema, { seed, rowCounts, generators })
    const path = await shareFromMenu()
    expect(path).toMatch(/^\/share\/Share\d{7}$/)

    // A private window: nobody signed in, nothing in the workspace.
    resetWorkspace()
    openShareLink(path, SIGNED_OUT)

    expect(await screen.findByRole('heading', { name: 'Shop demo', level: 1 })).toBeTruthy()
    for (const table of schema.tables) {
      expect(screen.getByRole('region', { name: `Table ${table.name}` })).toBeTruthy()
    }
    // The same seed gives the same rows: the owner's first customer is on the page.
    const customers = dataset.tables.find((table) => table.name === 'customers')
    const email = schema.tables
      .find((table) => table.name === 'customers')
      ?.columns.find((column) => column.name === 'email')
    const firstEmail = customers?.columns[email?.id ?? '']?.[0]
    if (typeof firstEmail !== 'string') throw new Error('no generated email')
    const region = screen.getByRole('region', { name: 'Table customers' })
    expect(await within(region).findByText(firstEmail)).toBeTruthy()
    expect(within(region).getByText('12 rows')).toBeTruthy()

    expect(screen.getByText(THEATER_SQL)).toBeTruthy()
    expect(screen.getByText('SELECT COUNT(*) FROM orders')).toBeTruthy()
    expect(screen.getByText(/Seed 777/)).toBeTruthy()

    // Forking needs an account: the visitor is sent to sign in, and back here afterwards.
    fireEvent.click(screen.getByRole('button', { name: 'Sign in to fork' }))
    expect(screen.getByText('sign-in page')).toBeTruthy()
  })

  it('forks into the workspace of a signed-in reader as a new, unsaved project', async () => {
    fillWorkspace()
    const shared = schemaStore.getState().schema
    const path = await shareFromMenu()
    resetWorkspace()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    openShareLink(path, SIGNED_IN)

    const fork = await screen.findByRole('button', { name: 'Fork into my workspace' })
    await act(async () => {
      fireEvent.click(fork)
    })
    expect(await screen.findByText('workspace')).toBeTruthy()
    expect(schemaStore.getState().schema).toEqual(shared)
    expect(dataStore.getState().seed).toBe(777)
    expect(theaterStore.getState().sql).toBe(THEATER_SQL)
    expect(projectStore.getState()).toMatchObject({ projectId: null, name: 'Shop demo (copy)' })
    // The workspace was empty, so nothing had to be confirmed.
    expect(window.confirm).not.toHaveBeenCalled()
  })

  it('asks before a fork replaces unsaved work', async () => {
    fillWorkspace()
    const path = await shareFromMenu()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    openShareLink(path, SIGNED_IN)
    const fork = await screen.findByRole('button', { name: 'Fork into my workspace' })
    await act(async () => {
      fireEvent.click(fork)
    })
    expect(confirm).toHaveBeenCalledOnce()
    expect(screen.queryByText('workspace')).toBeNull()
  })

  it('explains a link that does not exist', async () => {
    openShareLink('/share/Nope00000000', SIGNED_OUT)
    expect((await screen.findByRole('alert')).textContent).toMatch(/does not exist/)
  })
})
