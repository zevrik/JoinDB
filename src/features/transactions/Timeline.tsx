import { motion } from 'motion/react'
import type { CSSProperties } from 'react'
import { SESSION_IDS, type SessionId, type TxSnapshot, type Wait } from '../../engine/tx/types'
import { describeTarget } from './describe'
import styles from './Timeline.module.css'

/** Waits packed into as few rows as possible without two overlapping in one row. */
function packWaits(waits: readonly Wait[], now: number): Wait[][] {
  const rows: Wait[][] = []
  for (const wait of waits) {
    const row = rows.find((candidate) => {
      const last = candidate.at(-1)
      return last && (last.to ?? now) < wait.from
    })
    if (row) row.push(wait)
    else rows.push([wait])
  }
  return rows
}

function shortSql(sql: string): string {
  const flat = sql.replace(/\s+/g, ' ')
  return flat.length > 28 ? `${flat.slice(0, 27)}…` : flat
}

function waitEnding(wait: Wait): string {
  if (wait.endedBy === 'deadlock') return 'deadlock: rolled back'
  if (wait.to === null) return 'still waiting'
  return `got it at step ${wait.to}`
}

function Lane({
  session,
  snapshot,
  row,
}: {
  session: SessionId
  snapshot: TxSnapshot
  row: number
}) {
  const statements = snapshot.statements.filter((record) => record.session === session)
  const ticks = [...new Set(statements.map((record) => record.tick))]
  const waitRows = packWaits(
    snapshot.waits.filter((wait) => wait.waiter === session),
    snapshot.tick,
  )
  return (
    <>
      <div
        className={styles.laneLabel}
        data-session={session}
        style={{ gridRow: `${row} / span ${1 + waitRows.length}` }}
      >
        {session}
      </div>
      {ticks.map((tick) => (
        <div key={tick} className={styles.cell} style={{ gridRow: row, gridColumn: tick + 1 }}>
          {statements
            .filter((record) => record.tick === tick)
            .map((record) => (
              <span
                key={record.id}
                className={styles.chip}
                data-session={session}
                data-status={record.outcome.status}
                title={record.sql}
              >
                {shortSql(record.sql)}
              </span>
            ))}
        </div>
      ))}
      {waitRows.flatMap((waits, index) =>
        waits.map((wait) => {
          const end = wait.to ?? snapshot.tick
          const style: CSSProperties = {
            gridRow: row + 1 + index,
            gridColumn: `${wait.from + 1} / ${end + 2}`,
          }
          const holders = wait.holders.join(' and ')
          return (
            <motion.div
              key={wait.id}
              className={styles.wait}
              data-session={session}
              data-open={wait.to === null || undefined}
              data-deadlock={wait.endedBy === 'deadlock' || undefined}
              style={style}
              initial={{ opacity: 0, scaleX: 0.6 }}
              animate={{ opacity: 1, scaleX: 1 }}
              transition={{ duration: 0.3 }}
            >
              <span className={styles.waitText}>
                {session} waits for {holders} · {wait.mode} on {describeTarget(wait.target)} ·{' '}
                {waitEnding(wait)}
              </span>
              {wait.holders.map((holder) => (
                <span key={holder} className={styles.holder} data-session={holder}>
                  {holder}
                </span>
              ))}
            </motion.div>
          )
        }),
      )}
    </>
  )
}

/** Steps across, one lane per session. A bar marks each wait and points at whoever it waited for. */
export function Timeline({ snapshot }: { snapshot: TxSnapshot }) {
  const steps = Array.from({ length: snapshot.tick }, (_, index) => index + 1)
  const aWaitRows = packWaits(
    snapshot.waits.filter((wait) => wait.waiter === 'A'),
    snapshot.tick,
  ).length
  const rowOf: Record<SessionId, number> = { A: 2, B: 3 + aWaitRows }

  return (
    <section className={styles.timeline} aria-label="Timeline">
      <h2 className={styles.title}>Timeline</h2>
      {snapshot.tick === 0 ? (
        <p className={styles.empty}>Run a statement and each step appears here, with every wait.</p>
      ) : (
        <div className={styles.scroll}>
          <div
            className={styles.grid}
            style={{ gridTemplateColumns: `2.5rem repeat(${snapshot.tick}, minmax(7.5rem, 1fr))` }}
          >
            {steps.map((step) => (
              <div key={step} className={styles.step} style={{ gridColumn: step + 1 }}>
                Step {step}
              </div>
            ))}
            {SESSION_IDS.map((session) => (
              <Lane key={session} session={session} snapshot={snapshot} row={rowOf[session]} />
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
