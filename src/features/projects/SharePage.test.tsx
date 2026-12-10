// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useParams } from 'react-router'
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
const OWNER = auth({
  status: 'signed-in',
  user: { uid: 'owner', displayName: 'Owner', email: null, photoURL: null },
})

function SignInProbe() {
  const { state } = useLocation()
  return <p>sign-in page, then {JSON.stringify(state)}</p>
}

function ProjectProbe() {
  return <p>workspace {useParams().projectId}</p>
}

function openShareLink(path: string, value: AuthContextValue) {
  return render(
    <AuthContext value={value}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/share/:id" element={<SharePage />} />
          <Route path="/sign-in" element={<SignInProbe />} />
          <Route path="/projects/:projectId" element={<ProjectProbe />} />
          <Route path="/" element={<p>home page</p>} />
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
    // The link is the owner's project id: the share went with a save.
    const [projectId] = [...fakeStorage.projects.keys()]
    expect(path).toBe(`/share/${projectId}`)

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

    // Saving a copy needs an account: the visitor signs in, then comes back to finish the save.
    fireEvent.click(screen.getByRole('button', { name: 'Save to my projects' }))
    expect(screen.getByText(`sign-in page, then {"from":"${path}?save=1"}`)).toBeTruthy()
  })

  it("saves a copy to a signed-in reader's own projects and opens it, leaving the owner's alone", async () => {
    fillWorkspace()
    const path = await shareFromMenu()
    const [ownerProject] = [...fakeStorage.projects.entries()]
    resetWorkspace()
    openShareLink(path, SIGNED_IN)

    const save = await screen.findByRole('button', { name: 'Save to my projects' })
    await act(async () => {
      fireEvent.click(save)
    })
    const copies = [...fakeStorage.projects.entries()].filter(([, p]) => p.uid === 'reader')
    expect(copies).toHaveLength(1)
    const [copyId, copy] = copies[0] ?? []
    expect(await screen.findByText(`workspace ${copyId}`)).toBeTruthy()
    expect(copy?.json).toBe(ownerProject?.[1].json)
    // The owner's project and link are untouched.
    expect(fakeStorage.projects.get(ownerProject?.[0] ?? '')).toEqual(ownerProject?.[1])
    expect(fakeStorage.shared.size).toBe(1)
  })

  it('finishes the save by itself after the visitor signs in', async () => {
    fillWorkspace()
    const path = await shareFromMenu()
    openShareLink(`${path}?save=1`, SIGNED_IN)
    const copy = await screen.findByText(/^workspace /)
    const copies = [...fakeStorage.projects.entries()].filter(([, p]) => p.uid === 'reader')
    expect(copies).toHaveLength(1)
    expect(copy.textContent).toBe(`workspace ${copies[0]?.[0]}`)
  })

  it('takes the owner to their own project instead of making a copy', async () => {
    fillWorkspace()
    const path = await shareFromMenu()
    openShareLink(path, OWNER)
    const open = await screen.findByRole('button', { name: 'Open my project' })
    fireEvent.click(open)
    expect(screen.getByText(`workspace ${path.split('/').at(-1)}`)).toBeTruthy()
    expect(fakeStorage.projects.size).toBe(1)
  })

  it('explains a link that does not exist', async () => {
    openShareLink('/share/Nope0000000000000000', SIGNED_OUT)
    expect((await screen.findByRole('alert')).textContent).toMatch(/does not exist/)
  })
})
