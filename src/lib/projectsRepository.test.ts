import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EMPTY_SCHEMA } from '../engine/schema/types'
import type { ProjectSnapshot } from './projectSnapshot'
import { getProjectsRepository, ProjectsError } from './projectsRepository'

// An in-memory stand-in for the Firestore Lite SDK: documents by path, plus a record of writes.
const store = vi.hoisted(() => ({
  docs: new Map<string, Record<string, unknown>>(),
  writes: [] as { path: string; data: Record<string, unknown> }[],
  failWith: null as { code: string } | null,
  nextId: 0,
}))

vi.mock('./firebase', () => ({ firebaseApp: { name: 'test' } }))
vi.mock('firebase/firestore/lite', () => {
  const SERVER_TIME = { serverTime: true }
  type Ref = { path: string; id: string }
  const check = () => {
    if (store.failWith) throw store.failWith
  }
  const snapshot = (ref: Ref) => {
    const data = store.docs.get(ref.path)
    return { id: ref.id, exists: () => data !== undefined, data: () => data ?? {} }
  }
  return {
    getFirestore: () => ({}),
    collection: (_db: unknown, ...segments: string[]) => ({ path: segments.join('/') }),
    doc: (parent: { path?: string }, ...segments: string[]): Ref => {
      const path = parent.path ? [parent.path, ...segments] : segments
      if (path.length % 2 === 1) path.push(`auto${(store.nextId += 1)}`.padEnd(20, 'x'))
      return { path: path.join('/'), id: path.at(-1) ?? '' }
    },
    query: (collection: { path: string }) => collection,
    orderBy: () => null,
    limit: () => null,
    serverTimestamp: () => SERVER_TIME,
    getDoc: async (ref: Ref) => (check(), snapshot(ref)),
    getDocs: async (collection: { path: string }) => {
      check()
      const prefix = `${collection.path}/`
      const docs = [...store.docs.keys()]
        .filter((path) => path.startsWith(prefix) && !path.slice(prefix.length).includes('/'))
        .map((path) => snapshot({ path, id: path.slice(prefix.length) }))
      return { docs }
    },
    setDoc: async (ref: Ref, data: Record<string, unknown>) => {
      check()
      store.writes.push({ path: ref.path, data })
      const stored = { ...data }
      for (const [key, value] of Object.entries(stored)) {
        if (value === SERVER_TIME) stored[key] = { toDate: () => new Date('2026-01-02T03:04:05Z') }
      }
      store.docs.set(ref.path, stored)
    },
    deleteDoc: async (ref: Ref) => (check(), store.docs.delete(ref.path)),
  }
})

const snapshot: ProjectSnapshot = {
  version: 1,
  name: 'Shop',
  schema: EMPTY_SCHEMA,
  positions: {},
  data: { seed: 7, rowCounts: {}, generators: {} },
  indexes: [],
  queries: { theater: 'SELECT 1', joinAlgorithm: 'nested', compare: null, optimizer: null },
}

describe('projects repository', () => {
  beforeEach(() => {
    store.docs.clear()
    store.writes = []
    store.failWith = null
  })

  it('saves under the user, with exactly the fields the rules allow, and opens it again', async () => {
    const repository = getProjectsRepository()
    const id = await repository.save('u1', null, snapshot)
    expect(store.writes).toHaveLength(1)
    const [write] = store.writes
    expect(write?.path).toBe(`users/u1/projects/${id}`)
    expect(Object.keys(write?.data ?? {}).sort()).toEqual([
      'name',
      'snapshot',
      'updatedAt',
      'version',
    ])
    expect(write?.data).toMatchObject({ name: 'Shop', version: 1, updatedAt: { serverTime: true } })

    expect(await repository.load('u1', id)).toEqual({ id, snapshot })
    expect(await repository.list('u1')).toEqual([
      { id, name: 'Shop', updatedAt: new Date('2026-01-02T03:04:05Z') },
    ])

    // Saving again overwrites the same document.
    await repository.save('u1', id, { ...snapshot, name: 'Shop v2' })
    expect(store.writes.at(-1)?.path).toBe(`users/u1/projects/${id}`)
    await repository.remove('u1', id)
    expect(await repository.list('u1')).toEqual([])
  })

  it("shares a saved project under the project's own id, and deleting it removes the link", async () => {
    const repository = getProjectsRepository()
    const id = await repository.save('u1', null, snapshot)
    await repository.share('u1', id, snapshot)
    const write = store.writes.at(-1)
    expect(write?.path).toBe(`shared/${id}`)
    expect(Object.keys(write?.data ?? {}).sort()).toEqual([
      'createdAt',
      'ownerUid',
      'snapshot',
      'version',
    ])
    expect(write?.data.ownerUid).toBe('u1')
    const shared = await repository.loadShared(id)
    expect(shared).toMatchObject({ id, snapshot, ownerUid: 'u1' })

    // Sharing again replaces what the same link shows.
    await repository.share('u1', id, { ...snapshot, name: 'Shop v2' })
    expect((await repository.loadShared(id)).snapshot.name).toBe('Shop v2')

    await repository.remove('u1', id)
    expect(store.docs.has(`shared/${id}`)).toBe(false)
    await expect(repository.loadShared(id)).rejects.toMatchObject({ kind: 'not-found' })
  })

  it('deletes a project that was never shared without touching share links', async () => {
    const repository = getProjectsRepository()
    const id = await repository.save('u1', null, snapshot)
    await repository.remove('u1', id)
    expect(store.docs.has(`users/u1/projects/${id}`)).toBe(false)
    expect([...store.docs.keys()].some((path) => path.startsWith('shared/'))).toBe(false)
  })

  it('still opens links made before shares took the project id', async () => {
    const repository = getProjectsRepository()
    store.docs.set('shared/Oj3ZiuGez1T3', { snapshot: JSON.stringify(snapshot), ownerUid: 'u9' })
    expect(await repository.loadShared('Oj3ZiuGez1T3')).toMatchObject({ snapshot, ownerUid: 'u9' })
  })

  it('refuses damaged data and malformed ids', async () => {
    const repository = getProjectsRepository()
    store.docs.set('shared/AAAAAAAAAAAA', { snapshot: '{"version":1,"schema":7}' })
    await expect(repository.loadShared('AAAAAAAAAAAA')).rejects.toMatchObject({ kind: 'invalid' })
    await expect(repository.loadShared('../users/u1')).rejects.toMatchObject({ kind: 'not-found' })
    await expect(repository.loadShared('BBBBBBBBBBBB')).rejects.toMatchObject({ kind: 'not-found' })
  })

  it('explains server errors', async () => {
    const repository = getProjectsRepository()
    store.failWith = { code: 'permission-denied' }
    await expect(repository.list('u1')).rejects.toMatchObject({ kind: 'denied' })
    store.failWith = { code: 'unavailable' }
    const error = await repository.save('u1', null, snapshot).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ProjectsError)
    expect(error).toMatchObject({ kind: 'unavailable', message: /connection/ })
  })
})
