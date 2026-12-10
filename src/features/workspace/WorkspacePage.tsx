import { lazy, Suspense, useState } from 'react'
import { Button } from '../../components/Button'
import { FullPageStatus } from '../../components/FullPageStatus'
import { useAuth } from '../auth/useAuth'
import { ProjectMenu } from '../projects'
import styles from './WorkspacePage.module.css'

// The studios pull in CodeMirror, React Flow, the SQL parser and faker; load them after sign-in.
const SchemaStudio = lazy(() =>
  import('../schema').then((module) => ({ default: module.SchemaStudio })),
)
const DataForge = lazy(() => import('../data').then((module) => ({ default: module.DataForge })))
const QueryTheater = lazy(() =>
  import('../theater').then((module) => ({ default: module.QueryTheater })),
)
const CompareLab = lazy(() =>
  import('../compare').then((module) => ({ default: module.CompareLab })),
)
const OptimizerLab = lazy(() =>
  import('../optimizer').then((module) => ({ default: module.OptimizerLab })),
)

const TABS = [
  { id: 'schema', label: 'Schema' },
  { id: 'data', label: 'Data' },
  { id: 'queries', label: 'Queries' },
  { id: 'compare', label: 'Compare' },
  { id: 'optimize', label: 'Optimize' },
] as const

type TabId = (typeof TABS)[number]['id']

export function WorkspacePage() {
  const { state, signOut } = useAuth()
  const [tab, setTab] = useState<TabId>('schema')
  const user = state.status === 'signed-in' ? state.user : null
  const name = user?.displayName ?? user?.email ?? 'Signed in'

  return (
    <div className={styles.layout}>
      <header className={styles.header}>
        <div className={styles.project}>
          <span className={styles.brand}>JoinDB</span>
          {user && <ProjectMenu uid={user.uid} />}
        </div>
        <div className={styles.tabs} role="tablist" aria-label="Workspace">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`tab-${item.id}`}
              aria-selected={tab === item.id}
              aria-controls="workspace-panel"
              className={styles.tab}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className={styles.account}>
          {user?.photoURL && (
            <img
              className={styles.avatar}
              src={user.photoURL}
              alt=""
              width={28}
              height={28}
              referrerPolicy="no-referrer"
            />
          )}
          <span className={styles.name}>{name}</span>
          <Button variant="ghost" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </header>

      <main
        className={styles.main}
        id="workspace-panel"
        role="tabpanel"
        aria-labelledby={`tab-${tab}`}
      >
        {tab === 'schema' && (
          <Suspense fallback={<FullPageStatus message="Loading Schema Studio…" />}>
            <SchemaStudio />
          </Suspense>
        )}
        {tab === 'data' && (
          <Suspense fallback={<FullPageStatus message="Loading Data Forge…" />}>
            <DataForge onOpenSchema={() => setTab('schema')} />
          </Suspense>
        )}
        {tab === 'queries' && (
          <Suspense fallback={<FullPageStatus message="Loading Query Theater…" />}>
            <QueryTheater onOpenSchema={() => setTab('schema')} />
          </Suspense>
        )}
        {tab === 'compare' && (
          <Suspense fallback={<FullPageStatus message="Loading Compare…" />}>
            <CompareLab onOpenSchema={() => setTab('schema')} />
          </Suspense>
        )}
        {tab === 'optimize' && (
          <Suspense fallback={<FullPageStatus message="Loading Optimizer…" />}>
            <OptimizerLab onOpenSchema={() => setTab('schema')} />
          </Suspense>
        )}
      </main>
    </div>
  )
}
