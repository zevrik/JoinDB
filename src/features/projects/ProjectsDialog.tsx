import { useEffect, useState } from 'react'
import { Button } from '../../components/Button'
import { Dialog } from '../../components/Dialog'
import type { ProjectSummary } from '../../lib/projectsRepository'
import {
  confirmReplace,
  deleteProject,
  listProjects,
  openProject,
  startNewProject,
} from './projectActions'
import styles from './ProjectsDialog.module.css'
import { useProjectStore } from './projectStore'

type ProjectsDialogProps = {
  uid: string
  onClose: () => void
}

type Listing =
  | { status: 'loading' }
  | { status: 'done'; projects: ProjectSummary[] }
  | { status: 'error'; message: string }

const DATE_FORMAT = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' })

/** The user's saved projects: open one, start a new one, or delete one. */
export function ProjectsDialog({ uid, onClose }: ProjectsDialogProps) {
  const openId = useProjectStore((s) => s.projectId)
  const [listing, setListing] = useState<Listing>({ status: 'loading' })

  useEffect(() => {
    let current = true
    listProjects(uid).then(
      (projects) => current && setListing({ status: 'done', projects }),
      (error: unknown) =>
        current &&
        setListing({
          status: 'error',
          message: error instanceof Error ? error.message : String(error),
        }),
    )
    return () => {
      current = false
    }
  }, [uid])

  const open = async (id: string) => {
    if (!(await confirmReplace())) return
    onClose()
    await openProject(uid, id)
  }

  const startNew = async () => {
    if (!(await confirmReplace())) return
    onClose()
    await startNewProject()
  }

  const remove = async (project: ProjectSummary) => {
    if (!window.confirm(`Delete “${project.name}”? This cannot be undone.`)) return
    try {
      await deleteProject(uid, project.id)
      setListing((state) =>
        state.status === 'done'
          ? { status: 'done', projects: state.projects.filter((p) => p.id !== project.id) }
          : state,
      )
    } catch (error) {
      setListing({
        status: 'error',
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }

  return (
    <Dialog title="Projects" onClose={onClose}>
      <div>
        <Button variant="secondary" onClick={() => void startNew()}>
          New project
        </Button>
      </div>
      {listing.status === 'loading' && <p className={styles.note}>Loading your projects…</p>}
      {listing.status === 'error' && (
        <p className={styles.error} role="alert">
          {listing.message}
        </p>
      )}
      {listing.status === 'done' && listing.projects.length === 0 && (
        <p className={styles.note}>No saved projects yet. Save the open one to see it here.</p>
      )}
      {listing.status === 'done' && listing.projects.length > 0 && (
        <ul className={styles.list} aria-label="Saved projects">
          {listing.projects.map((project) => (
            <li
              key={project.id}
              className={styles.item}
              aria-label={project.name}
              data-open={project.id === openId || undefined}
            >
              <span className={styles.tile} aria-hidden="true">
                {project.name.trim().charAt(0).toUpperCase() || '?'}
              </span>
              <span className={styles.name}>
                {project.name}
                {project.id === openId && <span className={styles.open}> (open)</span>}
              </span>
              <span className={styles.date}>
                {project.updatedAt ? DATE_FORMAT.format(project.updatedAt) : ''}
              </span>
              <Button variant="secondary" onClick={() => void open(project.id)}>
                Open
              </Button>
              <Button
                variant="ghost"
                aria-label={`Delete ${project.name}`}
                onClick={() => void remove(project)}
              >
                Delete
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}
