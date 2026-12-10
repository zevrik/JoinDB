import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { projectIdOf, projectPath } from '../../lib/routes'
import { confirmReplace, openProject, startNewProject } from './projectActions'
import { projectStore, useProjectStore } from './projectStore'

/** Location state that asks /projects/new for an empty project instead of keeping the open one. */
export const FRESH_PROJECT = { fresh: true } as const

export type ProjectRouteStatus =
  { kind: 'ready' } | { kind: 'opening' } | { kind: 'error'; message: string }

type Outcome = 'done' | 'declined' | { error: string }

const READY: ProjectRouteStatus = { kind: 'ready' }
const OPENING: ProjectRouteStatus = { kind: 'opening' }

function isFresh(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'fresh' in state && state.fresh === true
}

/**
 * Keeps the open project and the URL in step. /projects/:projectId opens that project, so a
 * refresh or a bookmark lands on it again; the first save of a new project moves the URL from
 * /projects/new to the project's own path. Replacing work that is not saved asks first.
 */
export function useProjectRoute(uid: string): ProjectRouteStatus {
  const wanted = projectIdOf(useParams().projectId)
  const location = useLocation()
  const navigate = useNavigate()
  const openId = useProjectStore((s) => s.projectId)
  const fresh = isFresh(location.state)
  const [failure, setFailure] = useState<{ id: string; message: string } | null>(null)
  // One run per request: strict mode runs effects twice, which must not open or ask twice.
  const running = useRef<{ key: string; outcome: Promise<Outcome> } | null>(null)

  useEffect(() => {
    let cancelled = false
    const go = (id: string | null) => {
      void navigate(projectPath(id) + location.search, { replace: true })
    }
    const once = (key: string, work: () => Promise<Outcome>) => {
      if (running.current?.key !== key) {
        const outcome = work().finally(() => {
          if (running.current?.key === key) running.current = null
        })
        running.current = { key, outcome }
      }
      return running.current.outcome
    }

    if (fresh) {
      void once(`new:${location.key}`, async () => {
        if (!(await confirmReplace())) return 'declined'
        await startNewProject()
        return 'done'
      }).then((outcome) => {
        // Either way the request is cleared from history, so a refresh does not repeat it.
        if (!cancelled) go(outcome === 'done' ? null : projectStore.getState().projectId)
      })
      return () => {
        cancelled = true
      }
    }

    if (wanted === null) {
      // The first save gave the project an id: put it in the URL, so a refresh reopens it.
      if (openId !== null) go(openId)
      return
    }
    if (wanted === openId) return

    void once(`open:${wanted}`, async () => {
      if (!(await confirmReplace())) return 'declined'
      const error = await openProject(uid, wanted)
      return error === null ? 'done' : { error }
    }).then((outcome) => {
      if (cancelled) return
      if (outcome === 'declined') go(projectStore.getState().projectId)
      else if (outcome !== 'done') setFailure({ id: wanted, message: outcome.error })
    })
    return () => {
      cancelled = true
    }
  }, [fresh, wanted, openId, uid, location.key, location.search, navigate])

  if (fresh || wanted === null || wanted === openId) return READY
  if (failure?.id === wanted) return { kind: 'error', message: failure.message }
  return OPENING
}
