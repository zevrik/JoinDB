import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { BrandMark, BrandWordmark } from '../../components/BrandLogo'
import { Button } from '../../components/Button'
import { FullPageStatus } from '../../components/FullPageStatus'
import { getProjectsRepository, type SharedProject } from '../../lib/projectsRepository'
import { ROUTES } from '../../lib/routes'
import { useAuth } from '../auth/useAuth'
import { ExportButtons } from '../data'
import { forkSnapshot, hasUnsavedChanges } from './projectActions'
import styles from './SharedProject.module.css'
import { SharedQueries } from './SharedQueries'
import { SharedTables } from './SharedTables'
import { useSharedPreview } from './useSharedPreview'

type Loaded =
  | { id: string; status: 'done'; shared: SharedProject }
  | { id: string; status: 'error'; message: string }

const DATE_FORMAT = new Intl.DateTimeFormat('en-US', { dateStyle: 'long' })

/** A share link: a read-only copy anyone can open, and fork once signed in. */
export function SharePage() {
  const { id = '' } = useParams()
  // Keyed by id, so following another share link shows the loading state again.
  const [result, setResult] = useState<Loaded | null>(null)
  const loaded = result?.id === id ? result : null

  useEffect(() => {
    let current = true
    Promise.resolve()
      .then(() => getProjectsRepository().loadShared(id))
      .then(
        (shared) => current && setResult({ id, status: 'done', shared }),
        (error: unknown) =>
          current &&
          setResult({
            id,
            status: 'error',
            message: error instanceof Error ? error.message : String(error),
          }),
      )
    return () => {
      current = false
    }
  }, [id])

  if (!loaded) return <FullPageStatus message="Opening the shared project…" />
  if (loaded.status === 'error') {
    return (
      <main className={styles.missing}>
        <h1 className={styles.title}>Cannot open this link</h1>
        <p className={styles.note} role="alert">
          {loaded.message}
        </p>
        <Link className={styles.link} to={ROUTES.workspace}>
          Go to JoinDB
        </Link>
      </main>
    )
  }
  return <SharedProjectView shared={loaded.shared} />
}

function SharedProjectView({ shared }: { shared: SharedProject }) {
  const { snapshot, createdAt } = shared
  const { state } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const preview = useSharedPreview(snapshot.schema, snapshot.data)
  const signedIn = state.status === 'signed-in'

  const fork = async () => {
    if (!signedIn) {
      navigate(ROUTES.signIn, { state: { from: location.pathname } })
      return
    }
    if (
      (await hasUnsavedChanges()) &&
      !window.confirm('Your workspace has unsaved changes. Replace them with this copy?')
    ) {
      return
    }
    await forkSnapshot(snapshot)
    navigate(ROUTES.workspace)
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link className={styles.brand} to={ROUTES.workspace} aria-label="JoinDB">
          <BrandMark className={styles.brandMark} />
          <BrandWordmark className={styles.brandWordmark} />
        </Link>
        <div className={styles.heading}>
          <h1 className={styles.title}>{snapshot.name}</h1>
          <p className={styles.note}>
            Read-only copy{createdAt ? `, shared on ${DATE_FORMAT.format(createdAt)}` : ''}. Seed{' '}
            {snapshot.data.seed}: the rows below are generated from it, the same as the owner’s.
          </p>
        </div>
        <div className={styles.actions}>
          <Button onClick={() => void fork()} disabled={state.status === 'loading'}>
            {signedIn ? 'Fork into my workspace' : 'Sign in to fork'}
          </Button>
          <ExportButtons schema={snapshot.schema} config={snapshot.data} name={snapshot.name} />
        </div>
      </header>

      <main className={styles.body}>
        <section aria-labelledby="shared-schema">
          <h2 id="shared-schema" className={styles.section}>
            Schema and data
          </h2>
          {snapshot.schema.tables.length === 0 && (
            <p className={styles.note}>This project has no tables yet.</p>
          )}
          {preview.status === 'loading' && snapshot.schema.tables.length > 0 && (
            <p className={styles.note}>Generating the rows…</p>
          )}
          {preview.status === 'error' && (
            <p className={styles.note} role="alert">
              Could not generate the rows: {preview.message}
            </p>
          )}
          <SharedTables schema={snapshot.schema} config={snapshot.data} preview={preview} />
        </section>
        <section aria-labelledby="shared-queries">
          <h2 id="shared-queries" className={styles.section}>
            Queries
          </h2>
          <SharedQueries snapshot={snapshot} />
        </section>
      </main>
    </div>
  )
}
