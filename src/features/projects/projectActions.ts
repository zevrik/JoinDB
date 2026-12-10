import { encodeSnapshot, readName, type ProjectSnapshot } from '../../lib/projectSnapshot'
import { getProjectsRepository, type ProjectSummary } from '../../lib/projectsRepository'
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
  }
}

/** True when the workspace holds work that was never saved, or changed since it was. */
export async function hasUnsavedChanges(): Promise<boolean> {
  const { captureWorkspace } = await workspace()
  const { savedJson, name } = projectStore.getState()
  const current = captureWorkspace(readName(name))
  if (savedJson === null) return current.schema.tables.length > 0
  return encodeSnapshot(current) !== savedJson
}

export async function saveProject(uid: string): Promise<void> {
  const store = projectStore.getState()
  if (store.task) return
  store.started('saving')
  try {
    const snapshot = await capture()
    const projectId = await getProjectsRepository().save(uid, store.projectId, snapshot)
    projectStore
      .getState()
      .succeeded({ projectId, name: snapshot.name, savedJson: encodeSnapshot(snapshot) }, 'Saved')
  } catch (error) {
    projectStore.getState().failed(`Could not save: ${messageOf(error)}`)
  }
}

/** Freezes the workspace as it is now under a new link. Later edits are not shared. */
export async function shareProject(uid: string): Promise<void> {
  const store = projectStore.getState()
  if (store.task) return
  store.started('sharing')
  try {
    const id = await getProjectsRepository().share(uid, await capture())
    projectStore.getState().succeeded({ shareUrl: `${window.location.origin}${sharePath(id)}` })
  } catch (error) {
    projectStore.getState().failed(`Could not share: ${messageOf(error)}`)
  }
}

export async function openProject(uid: string, id: string): Promise<void> {
  const store = projectStore.getState()
  if (store.task) return
  store.started('opening')
  try {
    const { snapshot } = await getProjectsRepository().load(uid, id)
    projectStore.getState().succeeded(await open(snapshot, id, true), `Opened ${snapshot.name}`)
  } catch (error) {
    projectStore.getState().failed(`Could not open: ${messageOf(error)}`)
  }
}

export async function startNewProject(): Promise<void> {
  const { emptySnapshot } = await workspace()
  projectStore.getState().succeeded(await open(emptySnapshot(), null, true))
}

/** Copies a shared project into the workspace as a new, unsaved project. */
export async function forkSnapshot(snapshot: ProjectSnapshot): Promise<void> {
  const copy = { ...snapshot, name: readName(`${snapshot.name} (copy)`) }
  projectStore.getState().succeeded(await open(copy, null, false), `Forked ${snapshot.name}`)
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
