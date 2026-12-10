import { encodeSnapshot, readName, type ProjectSnapshot } from '../../lib/projectSnapshot'
import {
  getProjectsRepository,
  ProjectsError,
  type ProjectSummary,
} from '../../lib/projectsRepository'
import { sharePath } from '../../lib/routes'
import { projectStore } from './projectStore'

// The snapshot code imports every feature's store; load it on first use, not with the header.
const workspace = () => import('./workspaceSnapshot')

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

async function capture(): Promise<ProjectSnapshot> {
  const { captureWorkspace } = await workspace()
  return captureWorkspace(readName(projectStore.getState().name))
}

/** Puts a snapshot in the workspace and remembers it as the saved state. */
async function open(snapshot: ProjectSnapshot, projectId: string | null, saved: boolean) {
  const { applySnapshot, captureWorkspace } = await workspace()
  applySnapshot(snapshot)
  return {
    projectId,
    name: snapshot.name,
    savedJson: saved ? encodeSnapshot(captureWorkspace(snapshot.name)) : null,
    dirty: !saved && snapshot.schema.tables.length > 0,
  }
}

type Workspace = Awaited<ReturnType<typeof workspace>>

function isDirty({ captureWorkspace }: Workspace): boolean {
  const { savedJson, name } = projectStore.getState()
  const current = captureWorkspace(readName(name))
  if (savedJson === null) return current.schema.tables.length > 0
  return encodeSnapshot(current) !== savedJson
}

/** True when the workspace holds work that was never saved, or changed since it was. */
export async function hasUnsavedChanges(): Promise<boolean> {
  return isDirty(await workspace())
}

/** Asks before work that was never saved is replaced; true when it may go. */
export async function confirmReplace(): Promise<boolean> {
  if (!(await hasUnsavedChanges())) return true
  return window.confirm('The open project has unsaved changes. Replace it anyway?')
}

/** Waits for a quiet moment before loading every tab's code, so the first screen comes first. */
const PRELOAD_DELAY_MS = 500
/** Edits arrive keystroke by keystroke; compare once typing pauses. */
const CHECK_DELAY_MS = 200

/**
 * Keeps `dirty` in the project store up to date. The snapshot code (and with it every tab) is
 * loaded shortly after the workspace opens, which also makes the first switch to a tab instant.
 */
export function watchUnsavedChanges(): () => void {
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const unsubscribes: (() => void)[] = []

  const start = async () => {
    const loaded = await workspace()
    if (stopped) return
    const check = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        const dirty = isDirty(loaded)
        if (dirty !== projectStore.getState().dirty) projectStore.setState({ dirty })
      }, CHECK_DELAY_MS)
    }
    unsubscribes.push(
      loaded.subscribeWorkspace(check),
      projectStore.subscribe((state, previous) => {
        if (state.savedJson !== previous.savedJson || state.name !== previous.name) check()
      }),
    )
    check()
  }
  const delay = setTimeout(() => void start(), PRELOAD_DELAY_MS)

  return () => {
    stopped = true
    clearTimeout(delay)
    clearTimeout(timer)
    unsubscribes.forEach((unsubscribe) => unsubscribe())
  }
}

export async function saveProject(uid: string): Promise<void> {
  const store = projectStore.getState()
  if (store.task) return
  store.started('saving')
  try {
    const snapshot = await capture()
    const projectId = await getProjectsRepository().save(uid, store.projectId, snapshot)
    projectStore.getState().succeeded({
      projectId,
      name: snapshot.name,
      savedJson: encodeSnapshot(snapshot),
      dirty: false,
    })
  } catch (error) {
    projectStore.getState().failed(`Could not save: ${messageOf(error)}`)
  }
}

/**
 * Shares the project under its own id, so a project has one link that never changes. The project
 * is saved first (when it changed), and the link shows exactly what is saved; sharing again after
 * more edits updates what the same link shows.
 */
export async function shareProject(uid: string): Promise<void> {
  const store = projectStore.getState()
  if (store.task) return
  store.started('sharing')
  try {
    const snapshot = await capture()
    const savedJson = encodeSnapshot(snapshot)
    const repository = getProjectsRepository()
    const projectId =
      store.projectId !== null && savedJson === store.savedJson
        ? store.projectId
        : await repository.save(uid, store.projectId, snapshot)
    // Saved before sharing: if sharing fails, the next save still updates this same project.
    projectStore.setState({ projectId, name: snapshot.name, savedJson, dirty: false })
    await repository.share(uid, projectId, snapshot)
    projectStore
      .getState()
      .succeeded({ shareUrl: `${window.location.origin}${sharePath(projectId)}` })
  } catch (error) {
    // The project saved, so the account works: a refusal here means the database still runs
    // rules from before links took the project id.
    const refused = error instanceof ProjectsError && error.kind === 'denied'
    projectStore
      .getState()
      .failed(
        refused
          ? 'Could not share: the database refused it. Publish the latest firestore.rules (Firebase console → Firestore → Rules), then share again.'
          : `Could not share: ${messageOf(error)}`,
      )
  }
}

/** Loads a saved project into the workspace; the error message when it could not. */
export async function openProject(uid: string, id: string): Promise<string | null> {
  const store = projectStore.getState()
  if (store.task) return 'Another action is still running. Try again in a moment.'
  store.started('opening')
  try {
    const { snapshot } = await getProjectsRepository().load(uid, id)
    projectStore.getState().succeeded(await open(snapshot, id, true), `Opened ${snapshot.name}`)
    return null
  } catch (error) {
    const message = `Could not open: ${messageOf(error)}`
    projectStore.getState().failed(message)
    return message
  }
}

export async function startNewProject(): Promise<void> {
  const { emptySnapshot } = await workspace()
  projectStore.getState().succeeded(await open(emptySnapshot(), null, true))
}

/** Saves a shared project as a new project of the user's own; returns its id. */
export function saveSharedCopy(uid: string, snapshot: ProjectSnapshot): Promise<string> {
  return getProjectsRepository().save(uid, null, snapshot)
}

/** Empties the workspace on sign-out, so the next person on this browser starts clean. */
export async function clearWorkspace(): Promise<void> {
  projectStore.setState(projectStore.getInitialState())
  await startNewProject()
}

export function listProjects(uid: string): Promise<ProjectSummary[]> {
  return getProjectsRepository().list(uid)
}

export async function deleteProject(uid: string, id: string): Promise<void> {
  await getProjectsRepository().remove(uid, id)
  // The open project stays in the workspace; saving it again creates a new document.
  if (projectStore.getState().projectId === id) {
    projectStore.setState({ projectId: null, savedJson: null })
  }
}
