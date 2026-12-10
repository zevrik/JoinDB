import type { Value } from '../data/types'
import type { BoundExpr } from '../query/bindQuery'
import { toTruth } from '../query/sqlValues'
import { evaluateOnRow } from './rowExpr'
import type {
  IsolationLevel,
  LockMode,
  LockTarget,
  QueryResult,
  SessionId,
  TxRow,
  TxStatement,
  TxTable,
} from './types'

export type RowStatement = Extract<TxStatement, { kind: 'select' | 'update' | 'delete' | 'insert' }>

export type UndoEntry =
  | { kind: 'update'; table: string; rowId: number; before: Value[] }
  | { kind: 'insert'; table: string; rowId: number }
  | { kind: 'delete'; table: string; rowId: number }

export type Acquired = { granted: true; fresh: boolean } | { granted: false; holders: SessionId[] }

/** Where a statement stopped: the lock it asked for and who holds it. */
export type Blocked = { target: LockTarget; mode: LockMode; holders: SessionId[] }

/** What a statement needs from the simulator while it walks the rows. */
export type CursorContext = {
  session: SessionId
  level: IsolationLevel
  table: TxTable
  acquire: (target: LockTarget, mode: LockMode) => Acquired
  release: (target: LockTarget, mode: LockMode) => void
  /** Other sessions holding X on the row: its committed value is not known until they finish. */
  writersOf: (target: LockTarget) => SessionId[]
  /** The row as last committed, or null if it was inserted by a transaction still open. */
  committedValues: (row: TxRow) => Value[] | null
  newRowId: () => number
  undo: (entry: UndoEntry) => void
}

/**
 * A statement's progress. Rows are visited in id order, so a blocked statement picks up again at
 * the row it was waiting for, even if rows were added or removed while it waited.
 */
export type Cursor = {
  tableLocked: boolean
  lastRowId: number
  rows: Value[][]
  rowIds: number[]
  affected: number
  inserted: number
}

export function newCursor(): Cursor {
  return { tableLocked: false, lastRowId: 0, rows: [], rowIds: [], affected: 0, inserted: 0 }
}

/** Runs the statement on from where it stopped. Returns null when it finished. */
export function advance(
  statement: RowStatement,
  cursor: Cursor,
  ctx: CursorContext,
): Blocked | null {
  switch (statement.kind) {
    case 'select':
      return advanceSelect(statement, cursor, ctx)
    case 'insert':
      return advanceInsert(statement, cursor, ctx)
    case 'update':
    case 'delete':
      return advanceWrite(statement, cursor, ctx)
  }
}

export function finishedMessage(
  statement: RowStatement,
  cursor: Cursor,
): { message: string; result: QueryResult | null } {
  const count = (n: number) => `${n} ${n === 1 ? 'row' : 'rows'}`
  switch (statement.kind) {
    case 'select':
      return {
        message: count(cursor.rows.length),
        result: {
          columns: statement.columns.map((column) => column.label),
          rows: cursor.rows,
          rowIds: cursor.rowIds,
        },
      }
    case 'insert':
      return { message: `${count(cursor.affected)} inserted`, result: null }
    case 'update':
      return { message: `${count(cursor.affected)} updated`, result: null }
    case 'delete':
      return { message: `${count(cursor.affected)} deleted`, result: null }
  }
}

function nextRow(table: TxTable, after: number): TxRow | undefined {
  return table.rows.find((row) => row.id > after)
}

function matches(where: BoundExpr | null, values: readonly Value[]): boolean {
  return where === null || toTruth(evaluateOnRow(where, values)) === true
}

/**
 * Whether a row another session is changing could match, however that change ends: as it is now,
 * or as it was before. A row that cannot match either way is passed over without waiting, as an
 * index lookup would; only rows that might match have to wait for the other session.
 */
function mightMatch(where: BoundExpr | null, row: TxRow, ctx: CursorContext): boolean {
  if (row.deletedBy === null && matches(where, row.values)) return true
  const committed = ctx.committedValues(row)
  return committed !== null && matches(where, committed)
}

const tableTarget = (table: TxTable): LockTarget => ({ table: table.name, rowId: null })
const rowTarget = (table: TxTable, row: TxRow): LockTarget => ({ table: table.name, rowId: row.id })

/** Takes a table lock once per statement. */
function lockTable(cursor: Cursor, ctx: CursorContext, mode: LockMode): Blocked | null {
  if (cursor.tableLocked) return null
  const target = tableTarget(ctx.table)
  const acquired = ctx.acquire(target, mode)
  if (!acquired.granted) return { target, mode, holders: acquired.holders }
  cursor.tableLocked = true
  return null
}

/**
 * Read uncommitted takes no locks and sees other sessions' unfinished changes. Read committed
 * locks each row only while reading it. Repeatable read keeps the locks on the rows it returned
 * until the transaction ends. Serializable locks the whole table, so no writer can add a row the
 * next read would see.
 */
function advanceSelect(
  statement: Extract<RowStatement, { kind: 'select' }>,
  cursor: Cursor,
  ctx: CursorContext,
): Blocked | null {
  if (ctx.level === 'serializable') {
    const blocked = lockTable(cursor, ctx, 'S')
    if (blocked) return blocked
  }
  const rowLocks = ctx.level === 'read-committed' || ctx.level === 'repeatable-read'

  for (let row = nextRow(ctx.table, cursor.lastRowId); row; row = nextRow(ctx.table, row.id)) {
    const target = rowTarget(ctx.table, row)
    // Read uncommitted reads every row as it is now, unfinished changes and all.
    const writers = rowLocks ? ctx.writersOf(target) : []
    if (writers.length > 0 && mightMatch(statement.where, row, ctx)) {
      return { target, mode: 'S', holders: writers }
    }
    const match =
      writers.length === 0 && row.deletedBy === null && matches(statement.where, row.values)
    if (match) {
      const acquired = rowLocks ? ctx.acquire(target, 'S') : null
      const values = row.values
      cursor.rows.push(statement.columns.map((column) => evaluateOnRow(column.expr, values)))
      cursor.rowIds.push(row.id)
      // Read committed lets go as soon as the row is read; repeatable read keeps it until the end.
      if (acquired?.granted && acquired.fresh && ctx.level === 'read-committed') {
        ctx.release(target, 'S')
      }
    }
    cursor.lastRowId = row.id
  }
  return null
}

/**
 * UPDATE and DELETE wait for another writer of a row that might match, since its final value is
 * not known yet, then take X on the rows they change. This holds at every isolation level.
 */
function advanceWrite(
  statement: Extract<RowStatement, { kind: 'update' | 'delete' }>,
  cursor: Cursor,
  ctx: CursorContext,
): Blocked | null {
  const blocked = lockTable(cursor, ctx, 'IX')
  if (blocked) return blocked

  for (let row = nextRow(ctx.table, cursor.lastRowId); row; row = nextRow(ctx.table, row.id)) {
    const target = rowTarget(ctx.table, row)
    if (row.deletedBy !== ctx.session) {
      const writers = ctx.writersOf(target)
      if (writers.length > 0 && mightMatch(statement.where, row, ctx)) {
        return { target, mode: 'X', holders: writers }
      }
      if (writers.length === 0 && matches(statement.where, row.values)) {
        const acquired = ctx.acquire(target, 'X')
        if (!acquired.granted) return { target, mode: 'X', holders: acquired.holders }
        applyWrite(statement, row, ctx)
        cursor.affected += 1
      }
    }
    cursor.lastRowId = row.id
  }
  return null
}

function applyWrite(
  statement: Extract<RowStatement, { kind: 'update' | 'delete' }>,
  row: TxRow,
  ctx: CursorContext,
): void {
  const table = ctx.table.name
  if (statement.kind === 'delete') {
    ctx.undo({ kind: 'delete', table, rowId: row.id })
    row.deletedBy = ctx.session
    return
  }
  ctx.undo({ kind: 'update', table, rowId: row.id, before: row.values })
  // Every SET expression sees the row as it was before this statement, as in SQL.
  const before = row.values
  const after = [...before]
  for (const { column, value } of statement.set) after[column] = evaluateOnRow(value, before)
  row.values = after
}

function advanceInsert(
  statement: Extract<RowStatement, { kind: 'insert' }>,
  cursor: Cursor,
  ctx: CursorContext,
): Blocked | null {
  const blocked = lockTable(cursor, ctx, 'IX')
  if (blocked) return blocked

  for (const exprs of statement.rows.slice(cursor.inserted)) {
    const row: TxRow = {
      id: ctx.newRowId(),
      values: exprs.map((expr) => evaluateOnRow(expr, [])),
      insertedBy: ctx.session,
      deletedBy: null,
    }
    ctx.table.rows.push(row)
    // A brand-new row has no other holder, so this is always granted.
    ctx.acquire(rowTarget(ctx.table, row), 'X')
    ctx.undo({ kind: 'insert', table: ctx.table.name, rowId: row.id })
    cursor.inserted += 1
    cursor.affected += 1
  }
  return null
}
