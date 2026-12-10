import type { Value } from '../data/types'
import type { BoundExpr } from '../query/bindQuery'

/**
 * The transactions playground's own engine: two sessions, row locks under two-phase locking, and
 * a log of everything that happened. Separate from the query engine, which has no concurrency.
 */

export const SESSION_IDS = ['A', 'B'] as const
export type SessionId = (typeof SESSION_IDS)[number]

export const ISOLATION_LEVELS = [
  'read-uncommitted',
  'read-committed',
  'repeatable-read',
  'serializable',
] as const
export type IsolationLevel = (typeof ISOLATION_LEVELS)[number]

export const ISOLATION_LABELS: Record<IsolationLevel, string> = {
  'read-uncommitted': 'Read uncommitted',
  'read-committed': 'Read committed',
  'repeatable-read': 'Repeatable read',
  serializable: 'Serializable',
}

/** A table handed to the simulator: column names and plain rows. */
export type TxTableInput = { name: string; columns: string[]; rows: Value[][] }

export type TxRow = {
  /** Stable for the row's whole life, so locks and the UI can follow it. */
  id: number
  values: Value[]
  /** The session whose open transaction inserted the row, until it commits. */
  insertedBy: SessionId | null
  /** The session whose open transaction deleted the row, until it commits. */
  deletedBy: SessionId | null
}

export type TxTable = { name: string; columns: string[]; rows: TxRow[] }

/**
 * S (shared) to read, X (exclusive) to write. Writers also take IX on the whole table, which only
 * a table-wide S lock (a serializable read) conflicts with.
 */
export type LockMode = 'S' | 'X' | 'IX'

/** A row lock, or a whole-table lock when `rowId` is null. */
export type LockTarget = { table: string; rowId: number | null }

export type HeldLock = { session: SessionId; target: LockTarget; mode: LockMode }

export type SelectColumn = { label: string; expr: BoundExpr }

/** A statement checked against the tables. Column references point at column positions. */
export type TxStatement =
  | { kind: 'begin' }
  | { kind: 'commit' }
  | { kind: 'rollback' }
  | { kind: 'select'; table: string; columns: SelectColumn[]; where: BoundExpr | null }
  | {
      kind: 'update'
      table: string
      set: { column: number; value: BoundExpr }[]
      where: BoundExpr | null
    }
  | { kind: 'delete'; table: string; where: BoundExpr | null }
  /** Each row lists one value per table column, in column order. */
  | { kind: 'insert'; table: string; rows: BoundExpr[][] }

export type QueryResult = { columns: string[]; rows: Value[][]; rowIds: number[] }

export type StatementOutcome =
  /** Behind an earlier statement of the same run that has not finished. */
  | { status: 'queued' }
  /** Blocked on a lock: see the session's open wait. */
  | { status: 'waiting' }
  | { status: 'done'; message: string; result: QueryResult | null }
  | { status: 'error'; message: string }
  /** Never ran, because an earlier statement of the same run failed. */
  | { status: 'skipped' }

export type StatementRecord = {
  id: number
  session: SessionId
  sql: string
  /** The step at which it was run. */
  tick: number
  outcome: StatementOutcome
}

/** One stretch of time a session spent blocked. This is what the timeline draws. */
export type Wait = {
  id: number
  waiter: SessionId
  /** The sessions holding the lock the waiter needs. */
  holders: SessionId[]
  target: LockTarget
  mode: LockMode
  statementId: number
  from: number
  /** Null while still waiting. */
  to: number | null
  endedBy: 'granted' | 'deadlock' | null
}

export type TxEventBody =
  | { type: 'statement'; statementId: number; sql: string }
  | { type: 'begin'; level: IsolationLevel; implicit: boolean }
  | { type: 'lock'; target: LockTarget; mode: LockMode }
  | { type: 'release'; target: LockTarget; mode: LockMode }
  | { type: 'wait'; waitId: number }
  | { type: 'resume'; waitId: number }
  | { type: 'commit'; implicit: boolean }
  | { type: 'rollback'; reason: 'user' | 'deadlock' }
  | { type: 'deadlock'; cycle: SessionId[] }
  | { type: 'error'; statementId: number | null; message: string }

/** One thing that really happened, in order. Nothing here is scripted. */
export type TxEvent = { tick: number; session: SessionId } & TxEventBody

export type SessionSnapshot = {
  id: SessionId
  /** The level the next transaction will use. */
  level: IsolationLevel
  /** The level of the open transaction, or null when there is none. */
  transactionLevel: IsolationLevel | null
  /** True for a transaction opened with BEGIN, false for one statement's own transaction. */
  explicit: boolean
  /** The id of the open wait, while blocked. */
  waitId: number | null
}

export type TxSnapshot = {
  tick: number
  tables: TxTable[]
  locks: HeldLock[]
  sessions: Record<SessionId, SessionSnapshot>
  statements: StatementRecord[]
  waits: Wait[]
  events: TxEvent[]
}

/** What the user did, in order. Replaying the same commands always gives the same snapshot. */
export type TxCommand =
  | { kind: 'run'; session: SessionId; sql: string }
  | { kind: 'level'; session: SessionId; level: IsolationLevel }

export class TxError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TxError'
  }
}
