import { useEffect } from 'react'
import { Button } from '../../components/Button'
import type { IsolationLevel, SessionId } from '../../engine/tx/types'
import { useDataConfig } from '../data'
import { useSchemaStore } from '../schema'
import { DemoBar } from './DemoBar'
import { loadTables } from './loadTables'
import { ModeBar } from './ModeBar'
import { SessionPanel } from './SessionPanel'
import { SharedTables } from './SharedTables'
import { Timeline } from './Timeline'
import styles from './TransactionsLab.module.css'
import { txStore, useTxStore } from './txStore'
import { useTxSnapshot } from './useTxSnapshot'

type TransactionsLabProps = {
  /** Switches to the Schema tab, offered when the project has no tables. */
  onOpenSchema?: () => void
}

/** Phase 8: two sessions, row locks you can see, and a timeline of who waited for whom. */
export function TransactionsLab({ onOpenSchema }: TransactionsLabProps) {
  const schema = useSchemaStore((s) => s.schema)
  const config = useDataConfig()
  const mode = useTxStore((s) => s.mode)
  const drafts = useTxStore((s) => s.drafts)
  const commands = useTxStore((s) => s.commands)
  const demoLevel = useTxStore((s) => s.demoLevel)
  const demoStep = useTxStore((s) => s.demoStep)
  const tablesStatus = useTxStore((s) => s.tablesStatus)
  const tablesError = useTxStore((s) => s.tablesError)
  const actions = txStore.getState()
  const { snapshot, demo } = useTxSnapshot()

  useEffect(() => {
    if (mode === 'free' && schema.tables.length > 0) void loadTables(schema, config)
  }, [mode, schema, config])

  const free = demo === null
  const canReset = free ? commands.length > 0 : demoStep > 0
  const sessionProps = (session: SessionId) => ({
    session,
    snapshot,
    editor: free
      ? {
          draft: drafts[session],
          onDraftChange: (sql: string) => actions.setDraft(session, sql),
          onRun: () => actions.run(session),
        }
      : null,
    onLevelChange: free ? (level: IsolationLevel) => actions.setLevel(session, level) : null,
  })

  const center = () => {
    if (demo) {
      return (
        <>
          <DemoBar
            key={demo.id}
            demo={demo}
            level={demoLevel}
            step={demoStep}
            onLevelChange={actions.setDemoLevel}
            onStepChange={actions.setDemoStep}
          />
          <SharedTables snapshot={snapshot} />
        </>
      )
    }
    if (schema.tables.length === 0) {
      return (
        <div className={styles.empty}>
          <h2 className={styles.emptyTitle}>No tables in this project yet</h2>
          <p className={styles.emptyText}>
            Try one of the demos above, or build a schema to play with your own tables.
          </p>
          {onOpenSchema && <Button onClick={onOpenSchema}>Open Schema</Button>}
        </div>
      )
    }
    if (tablesStatus === 'error') {
      return <p className={styles.error}>Could not prepare your tables: {tablesError}</p>
    }
    if (tablesStatus !== 'ready') {
      return (
        <div className={styles.placeholder}>
          <p>Preparing your tables…</p>
        </div>
      )
    }
    return (
      <>
        <p className={styles.hint}>
          The first 20 rows of each table from the Data tab. Changes here stay in the playground.
        </p>
        <SharedTables snapshot={snapshot} />
      </>
    )
  }

  return (
    <div className={styles.lab}>
      <ModeBar
        mode={mode}
        onModeChange={actions.setMode}
        onReset={actions.reset}
        canReset={canReset}
      />
      <div className={styles.main}>
        <SessionPanel {...sessionProps('A')} />
        <div className={styles.center}>{center()}</div>
        <SessionPanel {...sessionProps('B')} />
      </div>
      <Timeline snapshot={snapshot} />
    </div>
  )
}
