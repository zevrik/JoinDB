import { useId } from 'react'
import { Button } from '../../components/Button'
import { SqlEditor } from '../../components/SqlEditor'
import {
  ISOLATION_LABELS,
  ISOLATION_LEVELS,
  type IsolationLevel,
  type SessionId,
  type TxSnapshot,
} from '../../engine/tx/types'
import { describeSession } from './describe'
import styles from './SessionPanel.module.css'
import { StatementLog } from './StatementLog'

type SessionPanelProps = {
  session: SessionId
  snapshot: TxSnapshot
  /** Free play has an editor; a demo types the statements itself. */
  editor: { draft: string; onDraftChange: (sql: string) => void; onRun: () => void } | null
  /** Null while a demo sets the level for both sessions. */
  onLevelChange: ((level: IsolationLevel) => void) | null
}

/** One session: its isolation level, what it is doing now, and everything it ran. */
export function SessionPanel({ session, snapshot, editor, onLevelChange }: SessionPanelProps) {
  const levelId = useId()
  const state = snapshot.sessions[session]
  const wait = snapshot.waits.find((candidate) => candidate.id === state.waitId)
  const statements = snapshot.statements.filter((record) => record.session === session)
  const waiting = wait !== undefined
  const levelPending =
    state.transactionLevel !== null && state.transactionLevel !== state.level && onLevelChange

  const run = () => {
    if (editor && !waiting && editor.draft.trim() !== '') editor.onRun()
  }

  return (
    <section className={styles.panel} data-session={session} aria-label={`Session ${session}`}>
      <header className={styles.header}>
        <span className={styles.badge} aria-hidden="true">
          {session}
        </span>
        <div className={styles.title}>
          <h2 className={styles.name}>Session {session}</h2>
          <p className={styles.status} data-waiting={waiting || undefined} aria-live="polite">
            {describeSession(state, wait)}
          </p>
        </div>
        <label className={styles.level} htmlFor={levelId}>
          <span className={styles.levelLabel}>Isolation</span>
          <select
            id={levelId}
            value={state.level}
            disabled={!onLevelChange}
            onChange={(event) => onLevelChange?.(event.target.value as IsolationLevel)}
          >
            {ISOLATION_LEVELS.map((level) => (
              <option key={level} value={level}>
                {ISOLATION_LABELS[level]}
              </option>
            ))}
          </select>
        </label>
      </header>
      {levelPending && (
        <p className={styles.note}>The new level applies from the next transaction.</p>
      )}

      {editor && (
        <div
          className={styles.editorArea}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault()
              run()
            }
          }}
        >
          <div className={styles.editor}>
            <SqlEditor
              label={`SQL for session ${session}`}
              value={editor.draft}
              onChange={editor.onDraftChange}
            />
          </div>
          <div className={styles.actions}>
            <Button onClick={run} disabled={waiting || editor.draft.trim() === ''}>
              Run in {session}
            </Button>
            {waiting ? (
              <span className={styles.hint}>
                Finish {wait.holders.join(' and ')} to let {session} go on.
              </span>
            ) : (
              <kbd className={styles.shortcut}>Ctrl + Enter</kbd>
            )}
          </div>
        </div>
      )}

      <div className={styles.log}>
        <StatementLog
          statements={statements}
          waits={snapshot.waits}
          emptyText={
            editor
              ? 'Nothing run yet. Statements outside BEGIN … COMMIT commit on their own.'
              : 'Nothing yet. Play the demo to see this session’s statements.'
          }
        />
      </div>
    </section>
  )
}
