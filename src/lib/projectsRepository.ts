import { firebaseApp } from './firebase'
import {
  decodeSnapshot,
  encodeSnapshot,
  readName,
  SNAPSHOT_VERSION,
  type ProjectSnapshot,
} from './projectSnapshot'

export type ProjectSummary = { id: string; name: string; updatedAt: Date | null }
export type SavedProject = { id: string; snapshot: ProjectSnapshot }
export type SharedProject = {
  id: string
  snapshot: ProjectSnapshot
  /** When it was last shared. */
  createdAt: Date | null
  /** Who shared it, so the owner's own link opens their project instead of offering a copy. */
  ownerUid: string | null
}

/**
 * A share has the id of the project it shows (a 20-character Firestore id). Links made before that
 * have 12-character random ids, and still open.
 */
const SHARE_ID_PATTERN = /^[A-Za-z0-9]{12,40}$/

/**
 * Saved projects live at users/{uid}/projects/{id} and share links at shared/{id}, as in the
 * roadmap. Each document holds the snapshot as JSON text plus the few fields the security rules
 * check; never generated rows.
 */
export type ProjectsRepository = {
  list: (uid: string) => Promise<ProjectSummary[]>
  load: (uid: string, id: string) => Promise<SavedProject>
  /** Creates the project when `id` is null; returns its id. */
  save: (uid: string, id: string | null, snapshot: ProjectSnapshot) => Promise<string>
  remove: (uid: string, id: string) => Promise<void>
  /**
   * Publishes a read-only copy of a saved project under the project's own id, replacing what an
   * earlier share of it showed. The rules let only the project's owner write it.
   */
  share: (uid: string, projectId: string, snapshot: ProjectSnapshot) => Promise<void>
  loadShared: (id: string) => Promise<SharedProject>
}

export type ProjectsErrorKind = 'not-found' | 'denied' | 'invalid' | 'unavailable'

export class ProjectsError extends Error {
  readonly kind: ProjectsErrorKind
  constructor(kind: ProjectsErrorKind, message: string) {
    super(message)
    this.name = 'ProjectsError'
    this.kind = kind
  }
}

/** The most projects the Open list shows, newest first. */
export const PROJECT_LIST_LIMIT = 50

type Firestore = typeof import('firebase/firestore/lite')

let repository: ProjectsRepository | null = null

/** The app's repository, backed by Firestore. Throws when Firebase is not configured. */
export function getProjectsRepository(): ProjectsRepository {
  if (!firebaseApp) {
    throw new ProjectsError('unavailable', 'Saving and sharing need Firebase to be configured.')
  }
  repository ??= createFirestoreRepository(firebaseApp)
  return repository
}

function createFirestoreRepository(app: NonNullable<typeof firebaseApp>): ProjectsRepository {
  // The SDK is only fetched once something is saved, opened or shared.
  let loaded: Promise<{ sdk: Firestore; db: ReturnType<Firestore['getFirestore']> }> | null = null
  const firestore = () => {
    loaded ??= import('firebase/firestore/lite').then((sdk) => ({ sdk, db: sdk.getFirestore(app) }))
    return loaded
  }

  return {
    list: (uid) =>
      guard(async () => {
        const { sdk, db } = await firestore()
        const projects = sdk.collection(db, 'users', uid, 'projects')
        const found = await sdk.getDocs(
          sdk.query(projects, sdk.orderBy('updatedAt', 'desc'), sdk.limit(PROJECT_LIST_LIMIT)),
        )
        return found.docs.map((doc) => {
          const data = doc.data()
          return { id: doc.id, name: readName(data.name), updatedAt: dateOf(data.updatedAt) }
        })
      }),

    load: (uid, id) =>
      guard(async () => {
        const { sdk, db } = await firestore()
        const found = await sdk.getDoc(sdk.doc(db, 'users', uid, 'projects', id))
        if (!found.exists()) throw new ProjectsError('not-found', 'That project no longer exists.')
        return { id, snapshot: decoded(found.data().snapshot) }
      }),

    save: (uid, id, snapshot) =>
      guard(async () => {
        const { sdk, db } = await firestore()
        const ref = id
          ? sdk.doc(db, 'users', uid, 'projects', id)
          : sdk.doc(sdk.collection(db, 'users', uid, 'projects'))
        await sdk.setDoc(ref, {
          name: snapshot.name,
          snapshot: encodeSnapshot(snapshot),
          version: SNAPSHOT_VERSION,
          updatedAt: sdk.serverTimestamp(),
        })
        return ref.id
      }),

    remove: (uid, id) =>
      guard(async () => {
        const { sdk, db } = await firestore()
        // The share link goes first, so a deleted project is never left public. Only a project
        // that was shared has one; anyone may read a share, so checking needs no extra rule.
        const share = sdk.doc(db, 'shared', id)
        if ((await sdk.getDoc(share)).exists()) await sdk.deleteDoc(share)
        await sdk.deleteDoc(sdk.doc(db, 'users', uid, 'projects', id))
      }),

    share: (uid, projectId, snapshot) =>
      guard(async () => {
        const { sdk, db } = await firestore()
        await sdk.setDoc(sdk.doc(db, 'shared', projectId), {
          snapshot: encodeSnapshot(snapshot),
          version: SNAPSHOT_VERSION,
          ownerUid: uid,
          createdAt: sdk.serverTimestamp(),
        })
      }),

    loadShared: (id) =>
      guard(async () => {
        if (!SHARE_ID_PATTERN.test(id)) throw notFoundShare()
        const { sdk, db } = await firestore()
        const found = await sdk.getDoc(sdk.doc(db, 'shared', id))
        if (!found.exists()) throw notFoundShare()
        const data = found.data()
        return {
          id,
          snapshot: decoded(data.snapshot),
          createdAt: dateOf(data.createdAt),
          ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : null,
        }
      }),
  }
}

function notFoundShare(): ProjectsError {
  return new ProjectsError(
    'not-found',
    'This share link does not exist. Check that it was copied whole.',
  )
}

function decoded(text: unknown): ProjectSnapshot {
  const result = decodeSnapshot(text)
  if (!result.ok) throw new ProjectsError('invalid', result.message)
  return result.snapshot
}

function dateOf(value: unknown): Date | null {
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    const toDate = value.toDate
    if (typeof toDate === 'function') {
      const date: unknown = toDate.call(value)
      if (date instanceof Date) return date
    }
  }
  return null
}

/** Turns Firestore's errors into ones the UI can explain. */
async function guard<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (error) {
    if (error instanceof ProjectsError) throw error
    const code =
      typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : ''
    if (code === 'permission-denied' || code === 'unauthenticated') {
      throw new ProjectsError('denied', 'You do not have access to this. Sign in again and retry.')
    }
    if (code === 'not-found') throw new ProjectsError('not-found', 'That project no longer exists.')
    throw new ProjectsError(
      'unavailable',
      'Could not reach the server. Check your connection and try again.',
    )
  }
}
