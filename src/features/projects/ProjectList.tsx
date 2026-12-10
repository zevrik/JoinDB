import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '../../components/Button'
import type { ProjectSummary } from '../../lib/projectsRepository'
import { projectPath, ROUTES } from '../../lib/routes'
import { deleteProject, listProjects } from './projectActions'
import styles from './ProjectList.module.css'
import { useProjectStore } from './projectStore'
import { FRESH_PROJECT } from './useProjectRoute'

type Listing =
  | { status: 'loading' }
  | { status: 'done'; projects: ProjectSummary[] }
  | { status: 'error'; message: string }

const DATE_FORMAT = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' })

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

/**
 * The dashboard's list of saved projects. Each card is a link to the project's own URL, so it
 * opens in a new tab too; asking before unsaved work is replaced happens where the project opens.
 */
export function ProjectList({ uid }: { uid: string }) {
  const openId = useProjectStore((s) => s.projectId)
  const openDirty = useProjectStore((s) => s.dirty)
  const [listing, setListing] = useState<Listing>({ status: 'loading' })
  const navigate = useNavigate()

  useEffect(() => {
    let current = true
    listProjects(uid).then(
      (projects) => current && setListing({ status: 'done', projects }),
      (error: unknown) => current && setListing({ status: 'error', message: messageOf(error) }),
    )
    return () => {
      current = false
    }
  }, [uid])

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
      setListing({ status: 'error', message: messageOf(error) })
    }
  }

  const count = listing.status === 'done' ? listing.projects.length : null

  return (
    <section className={styles.dashboard} aria-labelledby="projects-title">
      <div className={styles.top}>
        <div>
          <h1 id="projects-title" className={styles.title}>
            Your projects
          </h1>
          <p className={styles.note}>
            {count === null
              ? 'Saved to your account, ready on any device.'
              : `${count} saved ${count === 1 ? 'project' : 'projects'}`}
          </p>
        </div>
        <div className={styles.actions}>
          {openId === null && openDirty && (
            <Button variant="secondary" onClick={() => void navigate(ROUTES.newProject)}>
              Back to unsaved project
            </Button>
          )}
          <Button onClick={() => void navigate(ROUTES.newProject, { state: FRESH_PROJECT })}>
            <span aria-hidden="true">+</span> New project
          </Button>
        </div>
      </div>

      {listing.status === 'loading' && <p className={styles.note}>Loading your projects…</p>}
      {listing.status === 'error' && (
        <p className={styles.error} role="alert">
          {listing.message}
        </p>
      )}
      {listing.status === 'done' && listing.projects.length === 0 && (
        <div className={styles.empty}>
          <p>No saved projects yet. Start one, then press Save to keep it here.</p>
        </div>
      )}
      {listing.status === 'done' && listing.projects.length > 0 && (
        <ul className={styles.grid} aria-label="Saved projects">
          {listing.projects.map((project) => {
            const open = project.id === openId
            return (
              <li
                key={project.id}
                className={styles.card}
                aria-label={project.name}
                data-open={open || undefined}
              >
                <span className={styles.tile} aria-hidden="true">
                  {project.name.trim().charAt(0).toUpperCase() || '?'}
                </span>
                <div className={styles.text}>
                  <Link className={styles.link} to={projectPath(project.id)}>
                    {project.name}
                  </Link>
                  <span className={styles.date}>
                    {open
                      ? 'Open now'
                      : project.updatedAt
                        ? `Edited ${DATE_FORMAT.format(project.updatedAt)}`
                        : ''}
                  </span>
                </div>
                <button
                  type="button"
                  className={styles.delete}
                  aria-label={`Delete ${project.name}`}
                  title="Delete"
                  onClick={() => void remove(project)}
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5M7 7v4M9 7v4" />
                  </svg>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
