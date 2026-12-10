import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { BrandMark, BrandWordmark } from '../../components/BrandLogo'
import { Button } from '../../components/Button'
import { FullPageStatus } from '../../components/FullPageStatus'
import { getProjectsRepository, type SharedProject } from '../../lib/projectsRepository'
import { projectPath, ROUTES, sharePath } from '../../lib/routes'
import { useAuth } from '../auth/useAuth'
import { ExportButtons } from '../data'
import { saveSharedCopy } from './projectActions'
import styles from './SharedProject.module.css'
import { SharedQueries } from './SharedQueries'
import { SharedTables } from './SharedTables'
import { useSharedPreview } from './useSharedPreview'

type Loaded =
  | { id: string; status: 'done'; shared: SharedProject }
  | { id: string; status: 'error'; message: string }

const DATE_FORMAT = new Intl.DateTimeFormat('en-US', { dateStyle: 'long' })

/** Set on the way back from signing in, so the save the visitor asked for finishes by itself. */
const SAVE_PARAM = 'save'

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** A share link: a read-only copy anyone can open, and save to their own projects once signed in. */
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
        <Link className={styles.link} to={ROUTES.home}>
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
  const [params] = useSearchParams()
  const preview = useSharedPreview(snapshot.schema, snapshot.data)
  const uid = state.status === 'signed-in' ? state.user.uid : null
  // The owner's own link: their project is one click away, no copy needed.
  const own = uid !== null && uid === shared.ownerUid
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /** Saves the copy as a new project of the reader's own (never touching the owner's) and opens it. */
  const copyAndOpen = async (reader: string) => {
    try {
      const id = await saveSharedCopy(reader, snapshot)
      // Opening it asks first if the reader's workspace has unsaved work (useProjectRoute).
      void navigate(projectPath(id))
    } catch (caught) {
      setError(`Could not save a copy: ${messageOf(caught)}`)
      setSaving(false)
    }
  }

  const saveCopy = () => {
    if (uid === null) {
      void navigate(ROUTES.signIn, {
        state: { from: `${sharePath(shared.id)}?${SAVE_PARAM}=1` },
      })
      return
    }
    setSaving(true)
    setError(null)
    void copyAndOpen(uid)
  }

  // Back from signing in to save a copy: finish it once, and leave no ?save=1 to repeat it.
  const wantsSave = params.get(SAVE_PARAM) === '1'
  const finished = useRef(false)
  useEffect(() => {
    if (!wantsSave || uid === null || finished.current) return
    finished.current = true
    if (own) {
      void navigate(projectPath(shared.id), { replace: true })
      return
    }
    saveSharedCopy(uid, snapshot).then(
      (id) => void navigate(projectPath(id), { replace: true }),
      (caught: unknown) => setError(`Could not save a copy: ${messageOf(caught)}`),
    )
  })
  const busy = saving || (wantsSave && uid !== null && !own && error === null)

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link className={styles.brand} to={ROUTES.home} aria-label="JoinDB">
          <BrandMark className={styles.brandMark} />
          <BrandWordmark className={styles.brandWordmark} />
        </Link>
        <div className={styles.heading}>
          <h1 className={styles.title}>{snapshot.name}</h1>
          <p className={styles.note}>
            Read-only copy{createdAt ? `, shared on ${DATE_FORMAT.format(createdAt)}` : ''}. Seed{' '}
            {snapshot.data.seed}: the rows below are generated from it, the same as the owner’s.
          </p>
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
        </div>
        <div className={styles.actions}>
          {own ? (
            <Button onClick={() => void navigate(projectPath(shared.id))}>Open my project</Button>
          ) : (
            <Button
              onClick={saveCopy}
              disabled={state.status === 'loading' || busy}
              aria-busy={busy}
            >
              {busy ? 'Saving…' : 'Save to my projects'}
            </Button>
          )}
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
