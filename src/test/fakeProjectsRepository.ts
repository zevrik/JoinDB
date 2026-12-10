import { decodeSnapshot, encodeSnapshot, type ProjectSnapshot } from '../lib/projectSnapshot'
import type {
  ProjectsErrorKind,
  ProjectsRepository,
  ProjectSummary,
} from '../lib/projectsRepository'

/**
 * Stands in for lib/projectsRepository in UI tests: `vi.mock(path, () => import(this file))`.
 * Snapshots are stored as text and decoded on the way out, through the real validation.
 */
export class ProjectsError extends Error {
  readonly kind: ProjectsErrorKind
  constructor(kind: ProjectsErrorKind, message: string) {
    super(message)
    this.name = 'ProjectsError'
    this.kind = kind
  }
}

export const PROJECT_LIST_LIMIT = 50

export const fakeStorage = {
  projects: new Map<string, { uid: string; json: string; updatedAt: Date }>(),
  shared: new Map<string, string>(),
  next: 0,
  reset() {
    this.projects.clear()
    this.shared.clear()
    this.next = 0
  },
}

function decoded(text: string): ProjectSnapshot {
  const result = decodeSnapshot(text)
  if (!result.ok) throw new ProjectsError('invalid', result.message)
  return result.snapshot
}

const repository: ProjectsRepository = {
  list: async (uid) =>
    [...fakeStorage.projects]
      .filter(([, project]) => project.uid === uid)
      .map(([id, project]): ProjectSummary => ({
        id,
        name: decoded(project.json).name,
        updatedAt: project.updatedAt,
      })),
  load: async (uid, id) => {
    const project = fakeStorage.projects.get(id)
    if (!project || project.uid !== uid) {
      throw new ProjectsError('not-found', 'That project no longer exists.')
    }
    return { id, snapshot: decoded(project.json) }
  },
  save: async (uid, id, snapshot) => {
    const key = id ?? `project${(fakeStorage.next += 1)}`
    fakeStorage.projects.set(key, {
      uid,
      json: encodeSnapshot(snapshot),
      updatedAt: new Date('2026-03-04T05:06:07Z'),
    })
    return key
  },
  remove: async (_uid, id) => {
    fakeStorage.projects.delete(id)
  },
  share: async (_uid, snapshot) => {
    const id = `Share${String((fakeStorage.next += 1)).padStart(7, '0')}`
    fakeStorage.shared.set(id, encodeSnapshot(snapshot))
    return id
  },
  loadShared: async (id) => {
    const text = fakeStorage.shared.get(id)
    if (!text) {
      throw new ProjectsError(
        'not-found',
        'This share link does not exist. Check that it was copied whole.',
      )
    }
    return { id, snapshot: decoded(text), createdAt: new Date('2026-03-04T05:06:07Z') }
  },
}

export function getProjectsRepository(): ProjectsRepository {
  return repository
}
