import type { Value } from '../data/types'
import { blockersOf, covers, sameTarget } from './locks'
import { parseTxStatement } from './parseTxStatement'
import { splitStatements } from './splitStatements'
import {
  advance,
  finishedMessage,
  newCursor,
  type Acquired,
  type Blocked,
  type Cursor,
  type CursorContext,
  type RowStatement,
  type UndoEntry,
} from './statementCursor'
import {
  ISOLATION_LABELS,
  SESSION_IDS,
  TxError,
  type HeldLock,
  type IsolationLevel,
  type LockMode,
  type LockTarget,
  type SessionId,
  type StatementOutcome,
  type StatementRecord,
  type TxCommand,
  type TxEventBody,
  type TxEvent,
  type TxSnapshot,
  type TxStatement,
  type TxRow,
  type TxTable,
  type TxTableInput,
  type Wait,
} from './types'

type Pending = { record: StatementRecord; statement: TxStatement; cursor: Cursor; started: boolean }

type Session = {
  id: SessionId
  level: IsolationLevel
  transactionLevel: IsolationLevel | null
  explicit: boolean
  undo: UndoEntry[]
  /** The statements of the latest run that have not finished; the first may be blocked. */
  queue: Pending[]
  wait: Wait | null
}

/**
 * Runs statements from two sessions against shared tables under strict two-phase locking: locks
 * are taken as rows are touched and X locks are held until COMMIT or ROLLBACK. A statement that
 * needs a lock someone else holds stops and resumes by itself once the lock is free. A wait that
 * would close a cycle is a deadlock: the session that asked last is rolled back.
 *
 * Changes are made in place, with an undo log per transaction for ROLLBACK.
 */
export class TxSimulator {
  private tick = 0
  private nextStatementId = 1
  private nextWaitId = 1
  private readonly tables: TxTable[]
  private readonly nextRowIds = new Map<string, number>()
  private locks: HeldLock[] = []
  private readonly sessions: Record<SessionId, Session>
  private readonly statements: StatementRecord[] = []
  private readonly waits: Wait[] = []
  private readonly events: TxEvent[] = []

  constructor(tables: readonly TxTableInput[], level: IsolationLevel = 'read-committed') {
    this.tables = tables.map((table) => ({
      name: table.name,
      columns: [...table.columns],
      rows: table.rows.map((values, index) => ({
        id: index + 1,
        values: [...values],
        insertedBy: null,
        deletedBy: null,
      })),
    }))
    for (const table of this.tables) this.nextRowIds.set(table.name, table.rows.length + 1)
    const session = (id: SessionId): Session => ({
      id,
      level,
      transactionLevel: null,
      explicit: false,
      undo: [],
      queue: [],
      wait: null,
    })
    this.sessions = { A: session('A'), B: session('B') }
  }

  apply(command: TxCommand): void {
    if (command.kind === 'level') this.setLevel(command.session, command.level)
    else this.run(command.session, command.sql)
  }

  /** Applies from the session's next transaction, as SET TRANSACTION does. */
  setLevel(session: SessionId, level: IsolationLevel): void {
    this.sessions[session].level = level
  }

  /** Runs one or more statements in a session. Each run is one step on the timeline. */
  run(id: SessionId, sql: string): void {
    const texts = splitStatements(sql)
    if (texts.length === 0) return
    this.tick += 1
    const session = this.sessions[id]

    if (session.queue.length > 0) {
      const holders = session.wait?.holders.join(' and ') ?? 'the other session'
      this.reject(id, sql.trim(), `${id} is waiting for ${holders}. Finish ${holders} first.`)
      return
    }

    const statements: TxStatement[] = []
    for (const text of texts) {
      try {
        statements.push(parseTxStatement(text, this.tables))
      } catch (caught) {
        const message = caught instanceof TxError ? caught.message : 'Could not read the statement.'
        this.reject(
          id,
          text,
          texts.length > 1 ? `${message} Nothing in this run was started.` : message,
        )
        return
      }
    }

    statements.forEach((statement, index) => {
      const record = this.record(id, texts[index] ?? '', { status: 'queued' })
      session.queue.push({ record, statement, cursor: newCursor(), started: false })
    })
    this.drive(session)
  }

  snapshot(): TxSnapshot {
    const sessionSnapshot = (id: SessionId) => {
      const session = this.sessions[id]
      return {
        id,
        level: session.level,
        transactionLevel: session.transactionLevel,
        explicit: session.explicit,
        waitId: session.wait?.id ?? null,
      }
    }
    const sessions = { A: sessionSnapshot('A'), B: sessionSnapshot('B') }
    return structuredClone({
      tick: this.tick,
      tables: this.tables,
      locks: this.locks,
      sessions,
      statements: this.statements,
      waits: this.waits,
      events: this.events,
    })
  }

  private record(session: SessionId, sql: string, outcome: StatementOutcome): StatementRecord {
    const record: StatementRecord = {
      id: this.nextStatementId++,
      session,
      sql,
      tick: this.tick,
      outcome,
    }
    this.statements.push(record)
    return record
  }

  private reject(session: SessionId, sql: string, message: string): void {
    const record = this.record(session, sql, { status: 'error', message })
    this.emit(session, { type: 'error', statementId: record.id, message })
  }

  private emit(session: SessionId, body: TxEventBody): void {
    this.events.push({ tick: this.tick, session, ...body })
  }

  /** Runs the session's queued statements until they finish or one blocks. */
  private drive(session: Session): void {
    while (session.queue[0]) {
      const pending = session.queue[0]
      const wait = session.wait
      // Resume as soon as the lock it waited for is free, before the statement runs on.
      if (wait && blockersOf(this.locks, session.id, wait.target, wait.mode).length === 0) {
        this.closeWait(session, 'granted')
      }
      const blocked = this.execute(session, pending)
      if (blocked) {
        this.block(session, pending, blocked)
        return
      }
      if (session.wait) this.closeWait(session, 'granted')
      session.queue.shift()
    }
  }

  private execute(session: Session, pending: Pending): Blocked | null {
    const { statement, record } = pending
    if (!pending.started) {
      pending.started = true
      this.emit(session.id, { type: 'statement', statementId: record.id, sql: record.sql })
    }
    const done = (message: string) => {
      record.outcome = { status: 'done', message, result: null }
    }

    switch (statement.kind) {
      case 'begin':
        if (session.transactionLevel) {
          done('A transaction is already open; nothing changed.')
        } else {
          this.begin(session, false)
          done(`Transaction started (${ISOLATION_LABELS[session.level]}).`)
        }
        return null
      case 'commit':
      case 'rollback':
        if (!session.transactionLevel) {
          done('No transaction is open; nothing changed.')
        } else if (statement.kind === 'commit') {
          done('Committed.')
          this.commit(session, false)
        } else {
          done('Rolled back.')
          this.rollback(session, 'user')
        }
        return null
      default:
        return this.executeRows(session, pending, statement)
    }
  }

  private executeRows(session: Session, pending: Pending, statement: RowStatement): Blocked | null {
    if (!session.transactionLevel) this.begin(session, true)
    const table = this.tables.find((candidate) => candidate.name === statement.table)
    if (!table) throw new TxError(`Unknown table ${statement.table}.`)
    const blocked = advance(statement, pending.cursor, this.context(session, table))
    if (blocked) return blocked

    // Close the wait before committing: the commit may wake the other session, which must see
    // this one as running, not waiting.
    if (session.wait) this.closeWait(session, 'granted')
    const { message, result } = finishedMessage(statement, pending.cursor)
    pending.record.outcome = { status: 'done', message, result }
    if (!session.explicit) this.commit(session, true)
    return null
  }

  private context(session: Session, table: TxTable): CursorContext {
    const id = session.id
    return {
      session: id,
      level: session.transactionLevel ?? session.level,
      table,
      acquire: (target, mode) => this.acquire(id, target, mode),
      release: (target, mode) => this.release(id, target, mode),
      writersOf: (target) => blockersOf(this.locks, id, target, 'S'),
      committedValues: (row) => this.committedValues(table, row),
      newRowId: () => {
        const next = this.nextRowIds.get(table.name) ?? 1
        this.nextRowIds.set(table.name, next + 1)
        return next
      },
      undo: (entry) => session.undo.push(entry),
    }
  }

  /** A row before any open transaction changed it: the oldest undo entry for it says. */
  private committedValues(table: TxTable, row: TxRow): Value[] | null {
    for (const id of SESSION_IDS) {
      const first = this.sessions[id].undo.find(
        (entry) => entry.table === table.name && entry.rowId === row.id,
      )
      if (first?.kind === 'insert') return null
      if (first?.kind === 'update') return first.before
    }
    return row.values
  }

  private acquire(session: SessionId, target: LockTarget, mode: LockMode): Acquired {
    if (covers(this.locks, session, target, mode)) return { granted: true, fresh: false }
    const holders = blockersOf(this.locks, session, target, mode)
    if (holders.length > 0) return { granted: false, holders }
    // Upgrading S to X on a row: the X lock replaces the S lock.
    if (mode === 'X') {
      this.locks = this.locks.filter(
        (lock) => !(lock.session === session && sameTarget(lock.target, target)),
      )
    }
    this.locks.push({ session, target, mode })
    this.emit(session, { type: 'lock', target, mode })
    return { granted: true, fresh: true }
  }

  private release(session: SessionId, target: LockTarget, mode: LockMode): void {
    this.locks = this.locks.filter(
      (lock) =>
        !(lock.session === session && lock.mode === mode && sameTarget(lock.target, target)),
    )
    this.emit(session, { type: 'release', target, mode })
  }

  private begin(session: Session, implicit: boolean): void {
    session.transactionLevel = session.level
    session.explicit = !implicit
    this.emit(session.id, { type: 'begin', level: session.level, implicit })
  }

  private commit(session: Session, implicit: boolean): void {
    for (const table of this.tables) {
      table.rows = table.rows.filter((row) => row.deletedBy !== session.id)
      for (const row of table.rows) if (row.insertedBy === session.id) row.insertedBy = null
    }
    this.emit(session.id, { type: 'commit', implicit })
    this.endTransaction(session)
  }

  private rollback(session: Session, reason: 'user' | 'deadlock'): void {
    for (const entry of [...session.undo].reverse()) this.undo(entry)
    this.emit(session.id, { type: 'rollback', reason })
    this.endTransaction(session)
  }

  private undo(entry: UndoEntry): void {
    const table = this.tables.find((candidate) => candidate.name === entry.table)
    if (!table) return
    if (entry.kind === 'insert') {
      table.rows = table.rows.filter((row) => row.id !== entry.rowId)
      return
    }
    const row = table.rows.find((candidate) => candidate.id === entry.rowId)
    if (!row) return
    if (entry.kind === 'update') row.values = entry.before
    else row.deletedBy = null
  }

  /** Releases every lock the session holds, then lets any blocked session try again. */
  private endTransaction(session: Session): void {
    session.undo = []
    session.transactionLevel = null
    session.explicit = false
    for (const lock of this.locks.filter((held) => held.session === session.id)) {
      this.release(session.id, lock.target, lock.mode)
    }
    for (const id of SESSION_IDS) {
      const other = this.sessions[id]
      if (other.wait && other.queue.length > 0) this.drive(other)
    }
  }

  private block(session: Session, pending: Pending, blocked: Blocked): void {
    pending.record.outcome = { status: 'waiting' }
    const open = session.wait
    if (open && sameTarget(open.target, blocked.target) && open.mode === blocked.mode) {
      open.holders = blocked.holders
    } else {
      if (open) this.closeWait(session, 'granted')
      const wait: Wait = {
        id: this.nextWaitId++,
        waiter: session.id,
        holders: blocked.holders,
        target: blocked.target,
        mode: blocked.mode,
        statementId: pending.record.id,
        from: this.tick,
        to: null,
        endedBy: null,
      }
      this.waits.push(wait)
      session.wait = wait
      this.emit(session.id, { type: 'wait', waitId: wait.id })
    }
    const cycle = this.findCycle(session.id)
    if (cycle) this.abortDeadlock(session, cycle)
  }

  private closeWait(session: Session, endedBy: 'granted' | 'deadlock'): void {
    const wait = session.wait
    if (!wait) return
    wait.to = this.tick
    wait.endedBy = endedBy
    session.wait = null
    if (endedBy === 'granted') this.emit(session.id, { type: 'resume', waitId: wait.id })
  }

  /** The sessions on a wait-for cycle through `start`, in order, or null when there is none. */
  private findCycle(start: SessionId): SessionId[] | null {
    const visit = (id: SessionId, path: SessionId[]): SessionId[] | null => {
      for (const holder of this.sessions[id].wait?.holders ?? []) {
        if (holder === start) return path
        if (path.includes(holder)) continue
        const found = visit(holder, [...path, holder])
        if (found) return found
      }
      return null
    }
    return visit(start, [start])
  }

  private abortDeadlock(session: Session, cycle: SessionId[]): void {
    this.emit(session.id, { type: 'deadlock', cycle })
    this.closeWait(session, 'deadlock')
    const chain = cycle.map((id, index) => `${id} waits for ${cycle[(index + 1) % cycle.length]}`)
    const others = cycle.filter((id) => id !== session.id).join(' and ')
    const message = `Deadlock: ${chain.join(', ')}. ${session.id}'s transaction was rolled back so ${others} can go on.`
    const [head, ...rest] = session.queue
    if (head) {
      head.record.outcome = { status: 'error', message }
      this.emit(session.id, { type: 'error', statementId: head.record.id, message })
    }
    for (const pending of rest) pending.record.outcome = { status: 'skipped' }
    session.queue = []
    this.rollback(session, 'deadlock')
  }
}

/** Replays commands from the starting tables. The same input always gives the same snapshot. */
export function simulate(
  tables: readonly TxTableInput[],
  commands: readonly TxCommand[],
  level: IsolationLevel = 'read-committed',
): TxSnapshot {
  const simulator = new TxSimulator(tables, level)
  for (const command of commands) simulator.apply(command)
  return simulator.snapshot()
}
