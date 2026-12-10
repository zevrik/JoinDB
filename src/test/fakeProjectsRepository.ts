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
  shared: new Map<string, { ownerUid: string; json: string }>(),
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
    fakeStorage.shared.delete(id)
  },
  share: async (uid, projectId, snapshot) => {
    // As the rules: only the owner of a saved project can share it, under the project's id.
    if (fakeStorage.projects.get(projectId)?.uid !== uid) {
      throw new ProjectsError('denied', 'You do not have access to this.')
    }
    fakeStorage.shared.set(projectId, { ownerUid: uid, json: encodeSnapshot(snapshot) })
  },
  loadShared: async (id) => {
    const shared = fakeStorage.shared.get(id)
    if (!shared) {
      throw new ProjectsError(
        'not-found',
        'This share link does not exist. Check that it was copied whole.',
      )
    }
    return {
      id,
      snapshot: decoded(shared.json),
      createdAt: new Date('2026-03-04T05:06:07Z'),
      ownerUid: shared.ownerUid,
    }
  },
}

export function getProjectsRepository(): ProjectsRepository {
  return repository
}
