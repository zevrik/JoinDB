import { describe, expect, it } from 'vitest'
import { DEMO_TABLE } from './demos'
import { simulate } from './simulator'
import type { IsolationLevel, SessionId, TxCommand, TxSnapshot } from './types'

const run = (session: SessionId, sql: string): TxCommand => ({ kind: 'run', session, sql })
const level = (session: SessionId, value: IsolationLevel): TxCommand => ({
  kind: 'level',
  session,
  level: value,
})

function play(...commands: TxCommand[]): TxSnapshot {
  return simulate([DEMO_TABLE], commands)
}

const last = (snapshot: TxSnapshot, session: SessionId) =>
  snapshot.statements.filter((record) => record.session === session).at(-1)

function rowsOf(snapshot: TxSnapshot, session: SessionId) {
  const outcome = last(snapshot, session)?.outcome
  return outcome?.status === 'done' ? outcome.result?.rows : undefined
}

const balances = (snapshot: TxSnapshot) => snapshot.tables[0]?.rows.map((row) => row.values[2])
const row1 = { table: 'accounts', rowId: 1 }
const table = { table: 'accounts', rowId: null }

describe('step log', () => {
  it('records every lock an autocommit UPDATE takes and gives back', () => {
    const snapshot = play(run('A', 'UPDATE accounts SET balance = 0 WHERE id = 1'))
    expect(snapshot.events.map(({ tick: _tick, ...event }) => event)).toEqual([
      {
        session: 'A',
        type: 'statement',
        statementId: 1,
        sql: 'UPDATE accounts SET balance = 0 WHERE id = 1',
      },
      { session: 'A', type: 'begin', level: 'read-committed', implicit: true },
      { session: 'A', type: 'lock', target: table, mode: 'IX' },
      { session: 'A', type: 'lock', target: row1, mode: 'X' },
      { session: 'A', type: 'commit', implicit: true },
      { session: 'A', type: 'release', target: table, mode: 'IX' },
      { session: 'A', type: 'release', target: row1, mode: 'X' },
    ])
    expect(snapshot.statements[0]?.outcome).toEqual({
      status: 'done',
      message: '1 row updated',
      result: null,
    })
  })

  it('counts one step per run and logs waits and resumes in order', () => {
    const snapshot = play(
      run('B', 'BEGIN; UPDATE accounts SET balance = 1 WHERE id = 1'),
      run('A', 'SELECT balance FROM accounts WHERE id = 1'),
      run('B', 'COMMIT'),
    )
    expect(snapshot.tick).toBe(3)
    const types = snapshot.events.filter((event) => event.session === 'A').map((e) => e.type)
    expect(types).toEqual(['statement', 'begin', 'wait', 'resume', 'lock', 'release', 'commit'])
    expect(snapshot.events.find((event) => event.type === 'resume')?.tick).toBe(3)
    expect(rowsOf(snapshot, 'A')).toEqual([[1]])
  })
})

describe('transactions', () => {
  it('ROLLBACK undoes updates, inserts and deletes', () => {
    const snapshot = play(
      run(
        'A',
        "BEGIN; UPDATE accounts SET balance = balance * 2; INSERT INTO accounts VALUES (4, 'Dee', 10); DELETE FROM accounts WHERE id = 2; ROLLBACK",
      ),
    )
    expect(snapshot.tables[0]?.rows.map((row) => row.values)).toEqual(DEMO_TABLE.rows)
    expect(snapshot.locks).toEqual([])
  })

  it('COMMIT keeps changes and frees deleted rows for good', () => {
    const snapshot = play(
      run(
        'A',
        "BEGIN; INSERT INTO accounts (id, owner) VALUES (4, 'Dee'); DELETE FROM accounts WHERE id = 2; COMMIT",
      ),
    )
    expect(snapshot.tables[0]?.rows.map((row) => row.values)).toEqual([
      [1, 'Ana', 100],
      [3, 'Chen', 75],
      [4, 'Dee', null],
    ])
    expect(snapshot.tables[0]?.rows.every((row) => !row.insertedBy && !row.deletedBy)).toBe(true)
  })

  it('explains BEGIN inside a transaction and COMMIT outside one', () => {
    const snapshot = play(run('A', 'BEGIN; BEGIN; COMMIT; COMMIT'))
    expect(snapshot.statements.map((record) => record.outcome)).toMatchObject([
      { message: 'Transaction started (Read committed).' },
      { message: 'A transaction is already open; nothing changed.' },
      { message: 'Committed.' },
      { message: 'No transaction is open; nothing changed.' },
    ])
  })

  it('applies a new isolation level from the next transaction', () => {
    const snapshot = play(run('A', 'BEGIN'), level('A', 'serializable'))
    expect(snapshot.sessions.A).toMatchObject({
      level: 'serializable',
      transactionLevel: 'read-committed',
      explicit: true,
    })
  })
})

describe('reads at each level', () => {
  const pendingInsert = run('B', "BEGIN; INSERT INTO accounts VALUES (4, 'Dee', 500)")
  const bigBalances = 'SELECT owner FROM accounts WHERE balance > 90'

  it('read uncommitted sees rows another session inserted but has not committed', () => {
    const snapshot = play(level('A', 'read-uncommitted'), pendingInsert, run('A', bigBalances))
    expect(rowsOf(snapshot, 'A')).toEqual([['Ana'], ['Dee']])
  })

  it('read committed waits for an unfinished insert, then skips it if rolled back', () => {
    const waiting = play(pendingInsert, run('A', bigBalances))
    expect(last(waiting, 'A')?.outcome.status).toBe('waiting')
    const after = play(pendingInsert, run('A', bigBalances), run('B', 'ROLLBACK'))
    expect(rowsOf(after, 'A')).toEqual([['Ana']])
  })

  it('read uncommitted no longer sees a row another session deleted', () => {
    const deleting = run('B', 'BEGIN; DELETE FROM accounts WHERE id = 1')
    const all = 'SELECT id FROM accounts'
    expect(rowsOf(play(level('A', 'read-uncommitted'), deleting, run('A', all)), 'A')).toEqual([
      [2],
      [3],
    ])
    expect(last(play(deleting, run('A', all)), 'A')?.outcome.status).toBe('waiting')
  })

  it('passes over rows another session is changing when they cannot match', () => {
    const snapshot = play(
      run('B', 'BEGIN; UPDATE accounts SET balance = 1 WHERE id = 1'),
      run('A', 'SELECT owner FROM accounts WHERE id = 3'),
    )
    expect(rowsOf(snapshot, 'A')).toEqual([['Chen']])
    expect(snapshot.waits).toEqual([])
  })

  it('repeatable read lets a phantom in; serializable keeps it out', () => {
    const steps = (value: IsolationLevel) => [
      level('A', value),
      run('A', `BEGIN; ${bigBalances}`),
      run('B', "INSERT INTO accounts VALUES (4, 'Dee', 500)"),
      run('A', bigBalances),
    ]
    expect(rowsOf(play(...steps('repeatable-read')), 'A')).toEqual([['Ana'], ['Dee']])

    const serializable = play(...steps('serializable'))
    expect(rowsOf(serializable, 'A')).toEqual([['Ana']])
    expect(serializable.waits).toMatchObject([{ waiter: 'B', holders: ['A'], target: table }])
    const done = play(...steps('serializable'), run('A', 'COMMIT'))
    expect(done.tables[0]?.rows).toHaveLength(4)
  })
})

describe('locks', () => {
  it('upgrades its own S lock to X', () => {
    const snapshot = play(
      level('A', 'repeatable-read'),
      run(
        'A',
        'BEGIN; SELECT * FROM accounts WHERE id = 1; UPDATE accounts SET balance = 5 WHERE id = 1',
      ),
    )
    expect(snapshot.locks.filter((lock) => lock.target.rowId !== null)).toEqual([
      { session: 'A', target: row1, mode: 'X' },
    ])
  })

  it('two readers that both try to upgrade deadlock', () => {
    const read = 'BEGIN; SELECT * FROM accounts WHERE id = 1'
    const write = 'UPDATE accounts SET balance = 5 WHERE id = 1'
    const snapshot = play(
      level('A', 'repeatable-read'),
      level('B', 'repeatable-read'),
      run('A', read),
      run('B', read),
      run('A', write),
      run('B', write),
    )
    expect(snapshot.events.find((event) => event.type === 'deadlock')).toMatchObject({
      session: 'B',
      cycle: ['B', 'A'],
    })
    expect(balances(snapshot)?.[0]).toBe(5)
    expect(snapshot.sessions.A.transactionLevel).toBe('repeatable-read')
  })
})

describe('runs', () => {
  it('queues the rest of a run behind a blocked statement and finishes it later', () => {
    const blocked = play(
      run('A', 'BEGIN; UPDATE accounts SET balance = 1 WHERE id = 2'),
      run('B', 'BEGIN; UPDATE accounts SET balance = 2 WHERE id = 2; COMMIT'),
    )
    expect(blocked.statements.slice(-3).map((record) => record.outcome.status)).toEqual([
      'done',
      'waiting',
      'queued',
    ])
    const finished = play(
      run('A', 'BEGIN; UPDATE accounts SET balance = 1 WHERE id = 2'),
      run('B', 'BEGIN; UPDATE accounts SET balance = 2 WHERE id = 2; COMMIT'),
      run('A', 'COMMIT'),
    )
    expect(balances(finished)?.[1]).toBe(2)
    expect(finished.sessions.B.transactionLevel).toBeNull()
  })

  it('refuses new statements while the session waits', () => {
    const snapshot = play(
      run('B', 'BEGIN; DELETE FROM accounts WHERE id = 1'),
      run('A', 'DELETE FROM accounts WHERE id = 1'),
      run('A', 'SELECT * FROM accounts'),
    )
    expect(last(snapshot, 'A')?.outcome).toEqual({
      status: 'error',
      message: 'A is waiting for B. Finish B first.',
    })
  })

  it('skips what is left of a run when its statement is the deadlock victim', () => {
    const snapshot = play(
      run('A', 'BEGIN; UPDATE accounts SET balance = 0 WHERE id = 1'),
      run('B', 'BEGIN; UPDATE accounts SET balance = 0 WHERE id = 2'),
      run('A', 'UPDATE accounts SET balance = 9 WHERE id = 2'),
      run('B', 'UPDATE accounts SET balance = 9 WHERE id = 1; COMMIT'),
    )
    expect(snapshot.statements.slice(-2).map((record) => record.outcome.status)).toEqual([
      'error',
      'skipped',
    ])
  })

  it('runs nothing when any statement of a run does not parse', () => {
    const snapshot = play(run('A', 'BEGIN; SELEC 1'))
    expect(snapshot.statements).toHaveLength(1)
    expect(snapshot.statements[0]).toMatchObject({ sql: 'SELEC 1', outcome: { status: 'error' } })
    expect(snapshot.sessions.A.transactionLevel).toBeNull()
  })

  it('ignores an empty run', () => {
    expect(play(run('A', '  ; -- nothing\n')).tick).toBe(0)
  })
})
