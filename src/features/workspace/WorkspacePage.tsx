import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { FullPageStatus } from '../../components/FullPageStatus'
import { ROUTES } from '../../lib/routes'
import { ownsKeys } from '../../lib/shortcuts'
import { useAuth } from '../auth/useAuth'
import { useProjectRoute } from '../projects'
import { ShortcutsDialog } from './ShortcutsDialog'
import { WorkspaceHeader } from './WorkspaceHeader'
import styles from './WorkspacePage.module.css'
import { DEFAULT_TAB, tabFromParam, type TabId } from './tabs'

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

const TransactionsLab = lazy(() =>
  import('../transactions').then((module) => ({ default: module.TransactionsLab })),
)

const NormalizeLab = lazy(() =>
  import('../normalize').then((module) => ({ default: module.NormalizeLab })),
)

const PANEL_ID = 'workspace-panel'

export function WorkspacePage() {
  const { state } = useAuth()
  // The project lives in the URL (/projects/:projectId), so a refresh opens it again.
  const route = useProjectRoute(state.status === 'signed-in' ? state.user.uid : '')
  // The tab lives in the URL (?tab=queries): links open it, and Back returns to the last one.
  const [params, setParams] = useSearchParams()
  const tab = tabFromParam(params.get('tab'))
  const setTab = (next: TabId) => {
    if (next !== tab) setParams(next === DEFAULT_TAB ? {} : { tab: next })
  }
  const openSchema = () => setTab('schema')
  const [showShortcuts, setShowShortcuts] = useState(false)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '?' || event.ctrlKey || event.metaKey || event.altKey) return
      if (ownsKeys(event.target)) return
      event.preventDefault()
      setShowShortcuts(true)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  if (route.kind === 'opening') return <FullPageStatus message="Opening your project…" />
  if (route.kind === 'error') {
    return (
      <main className={styles.missing}>
        <h1 className={styles.missingTitle}>Cannot open this project</h1>
        <p className={styles.missingText} role="alert">
          {route.message}
        </p>
        <Link className={styles.missingLink} to={ROUTES.projects}>
          Back to your projects
        </Link>
      </main>
    )
  }

  return (
    <div className={styles.layout}>
      <WorkspaceHeader
        tab={tab}
        onTabChange={setTab}
        panelId={PANEL_ID}
        onShowShortcuts={() => setShowShortcuts(true)}
      />
      <main className={styles.main} id={PANEL_ID} role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'schema' && (
          <Suspense fallback={<FullPageStatus message="Loading Schema Studio…" />}>
            <SchemaStudio />
          </Suspense>
        )}
        {tab === 'data' && (
          <Suspense fallback={<FullPageStatus message="Loading Data Forge…" />}>
            <DataForge onOpenSchema={openSchema} />
          </Suspense>
        )}
        {tab === 'queries' && (
          <Suspense fallback={<FullPageStatus message="Loading Query Theater…" />}>
            <QueryTheater onOpenSchema={openSchema} />
          </Suspense>
        )}
        {tab === 'compare' && (
          <Suspense fallback={<FullPageStatus message="Loading Compare…" />}>
            <CompareLab onOpenSchema={openSchema} />
          </Suspense>
        )}
        {tab === 'optimize' && (
          <Suspense fallback={<FullPageStatus message="Loading Optimizer…" />}>
            <OptimizerLab onOpenSchema={openSchema} />
          </Suspense>
        )}
        {tab === 'transactions' && (
          <Suspense fallback={<FullPageStatus message="Loading Transactions…" />}>
            <TransactionsLab onOpenSchema={openSchema} />
          </Suspense>
        )}
        {tab === 'normalize' && (
          <Suspense fallback={<FullPageStatus message="Loading Normalize…" />}>
            <NormalizeLab onOpenSchema={openSchema} />
          </Suspense>
        )}
      </main>
      {showShortcuts && <ShortcutsDialog onClose={() => setShowShortcuts(false)} />}
    </div>
  )
}
