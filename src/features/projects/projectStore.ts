import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { DEFAULT_PROJECT_NAME } from '../../lib/projectSnapshot'

export type ProjectTask = 'saving' | 'sharing' | 'opening'

export type ProjectNotice = { tone: 'success' | 'error'; text: string }

export type ProjectState = {
  /** Null until the workspace is saved for the first time. */
  projectId: string | null
  name: string
  /** The workspace as last saved or opened, to tell whether there are unsaved changes. */
  savedJson: string | null
  task: ProjectTask | null
  notice: ProjectNotice | null
  /** The link of the latest share, shown in the share dialog. */
  shareUrl: string | null
  /** The workspace differs from what was last saved or opened. */
  dirty: boolean
}

export type ProjectActions = {
  setName: (name: string) => void
  started: (task: ProjectTask) => void
  succeeded: (patch: Partial<ProjectState>, notice?: string) => void
  failed: (message: string) => void
  dismiss: () => void
}

export type ProjectStore = ProjectState & ProjectActions

export function createProjectStore() {
  return createStore<ProjectStore>()((set) => ({
    projectId: null,
    name: DEFAULT_PROJECT_NAME,
    savedJson: null,
    task: null,
    notice: null,
    shareUrl: null,
    dirty: false,
    setName: (name) => set({ name }),
    started: (task) => set({ task, notice: null }),
    succeeded: (patch, notice) =>
      set({ ...patch, task: null, notice: notice ? { tone: 'success', text: notice } : null }),
    failed: (text) => set({ task: null, notice: { tone: 'error', text } }),
    dismiss: () => set({ notice: null, shareUrl: null }),
  }))
}

/** Kept outside the components, so the open project survives switching tabs. */
export const projectStore = createProjectStore()

export function useProjectStore<T>(selector: (state: ProjectStore) => T): T {
  return useStore(projectStore, selector)
}
