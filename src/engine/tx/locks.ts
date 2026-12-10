import { SESSION_IDS, type HeldLock, type LockMode, type LockTarget, type SessionId } from './types'

export function sameTarget(a: LockTarget, b: LockTarget): boolean {
  return a.table === b.table && a.rowId === b.rowId
}

/**
 * Lock compatibility. X conflicts with everything. S and IX conflict with each other: a table-wide
 * read lock keeps writers out, and a writer keeps table-wide readers out. S with S, and IX with IX,
 * are fine.
 */
export function conflicts(requested: LockMode, held: LockMode): boolean {
  if (requested === 'X' || held === 'X') return true
  return requested !== held
}

/** True when the session already holds a lock at least as strong as `mode` on the target. */
export function covers(
  locks: readonly HeldLock[],
  session: SessionId,
  target: LockTarget,
  mode: LockMode,
): boolean {
  return locks.some(
    (lock) =>
      lock.session === session &&
      sameTarget(lock.target, target) &&
      (lock.mode === mode || (lock.mode === 'X' && mode === 'S')),
  )
}

/** The other sessions whose locks on the target stop `session` from taking `mode`, in order. */
export function blockersOf(
  locks: readonly HeldLock[],
  session: SessionId,
  target: LockTarget,
  mode: LockMode,
): SessionId[] {
  const blocking = new Set(
    locks
      .filter(
        (lock) =>
          lock.session !== session && sameTarget(lock.target, target) && conflicts(mode, lock.mode),
      )
      .map((lock) => lock.session),
  )
  return SESSION_IDS.filter((id) => blocking.has(id))
}
