import { describe, expect, it } from 'vitest'
import { DEMO_TABLE, TX_DEMOS, demoCommands, type TxDemoId } from './demos'
import { simulate } from './simulator'
import { ISOLATION_LEVELS, type IsolationLevel, type TxSnapshot } from './types'

function play(id: TxDemoId, level: IsolationLevel, count?: number): TxSnapshot {
  const demo = TX_DEMOS.find((candidate) => candidate.id === id)
  if (!demo) throw new Error(`No demo ${id}`)
  return simulate([DEMO_TABLE], demoCommands(demo, level, count))
}

/** The statement run at demo step `step` (1-based). */
function statementAt(snapshot: TxSnapshot, step: number) {
  const record = snapshot.statements.find((candidate) => candidate.tick === step)
  if (!record) throw new Error(`No statement at step ${step}`)
  return record
}

function resultRows(snapshot: TxSnapshot, step: number) {
  const { outcome } = statementAt(snapshot, step)
  if (outcome.status !== 'done') throw new Error(`Step ${step} is ${outcome.status}`)
  return outcome.result?.rows
}

const balances = (snapshot: TxSnapshot) =>
  snapshot.tables[0]?.rows.map((row) => [row.values[0], row.values[2]])

const LOCKING_READS = ['read-committed', 'repeatable-read', 'serializable'] as const

describe('dirty read demo', () => {
  it('read uncommitted sees the balance B never committed', () => {
    const atRead = play('dirty-read', 'read-uncommitted', 4)
    expect(resultRows(atRead, 4)).toEqual([['Ana', 60]])
    expect(atRead.waits).toEqual([])

    const end = play('dirty-read', 'read-uncommitted')
    expect(balances(end)).toEqual([
      [1, 100],
      [2, 50],
      [3, 75],
    ])
  })

  it.each(LOCKING_READS)('%s waits for B, then reads the committed value', (level) => {
    const atRead = play('dirty-read', level, 4)
    expect(statementAt(atRead, 4).outcome).toEqual({ status: 'waiting' })
    expect(atRead.waits).toMatchObject([{ waiter: 'A', holders: ['B'], from: 4, to: null }])
    expect(atRead.sessions.A.waitId).toBe(atRead.waits[0]?.id)

    const end = play('dirty-read', level)
    expect(resultRows(end, 4)).toEqual([['Ana', 100]])
    expect(end.waits).toMatchObject([{ waiter: 'A', holders: ['B'], from: 4, to: 5 }])
    expect(end.waits[0]?.endedBy).toBe('granted')
    expect(end.locks).toEqual([])
  })

  it('read committed and repeatable read wait on the row, serializable on the table', () => {
    expect(play('dirty-read', 'read-committed', 4).waits[0]?.target).toEqual({
      table: 'accounts',
      rowId: 1,
    })
    expect(play('dirty-read', 'serializable', 4).waits[0]?.target).toEqual({
      table: 'accounts',
      rowId: null,
    })
  })
})

describe('non-repeatable read demo', () => {
  it.each(['read-uncommitted', 'read-committed'] as const)(
    '%s lets B change the row between the two reads',
    (level) => {
      const end = play('non-repeatable-read', level)
      expect(resultRows(end, 2)).toEqual([['Ana', 100]])
      expect(resultRows(end, 4)).toEqual([['Ana', 150]])
      expect(end.waits).toEqual([])
    },
  )

  it.each(['repeatable-read', 'serializable'] as const)(
    '%s makes B wait so both reads agree',
    (level) => {
      const atSecondRead = play('non-repeatable-read', level, 4)
      expect(statementAt(atSecondRead, 3).outcome).toEqual({ status: 'waiting' })
      expect(resultRows(atSecondRead, 4)).toEqual([['Ana', 100]])

      const end = play('non-repeatable-read', level)
      expect(end.waits).toMatchObject([{ waiter: 'B', holders: ['A'], from: 3, to: 5 }])
      expect(statementAt(end, 3).outcome).toMatchObject({
        status: 'done',
        message: '1 row updated',
      })
      expect(balances(end)?.[0]).toEqual([1, 150])
    },
  )

  it('repeatable read holds the S lock on the row it read until commit', () => {
    const afterRead = play('non-repeatable-read', 'repeatable-read', 2)
    expect(afterRead.locks).toEqual([
      { session: 'A', target: { table: 'accounts', rowId: 1 }, mode: 'S' },
    ])
    // Read committed lets go as soon as the row is read.
    expect(play('non-repeatable-read', 'read-committed', 2).locks).toEqual([])
  })
})

describe('deadlock demo', () => {
  it.each(ISOLATION_LEVELS)('%s: B is rolled back and A finishes', (level) => {
    const atCycle = play('deadlock', level, 6)
    const deadlock = atCycle.events.find((event) => event.type === 'deadlock')
    expect(deadlock).toMatchObject({ session: 'B', tick: 6, cycle: ['B', 'A'] })
    expect(statementAt(atCycle, 6).outcome).toMatchObject({ status: 'error' })
    expect(statementAt(atCycle, 5).outcome).toMatchObject({ status: 'done' })
    expect(atCycle.waits).toMatchObject([
      { waiter: 'A', holders: ['B'], from: 5, to: 6, endedBy: 'granted' },
      { waiter: 'B', holders: ['A'], from: 6, to: 6, endedBy: 'deadlock' },
    ])
    expect(atCycle.sessions.B.transactionLevel).toBeNull()

    const end = play('deadlock', level)
    expect(balances(end)).toEqual([
      [1, 90],
      [2, 60],
      [3, 75],
    ])
    expect(end.locks).toEqual([])
  })

  it('shows both X locks while the transfers are half done', () => {
    const halfway = play('deadlock', 'read-committed', 4)
    const rowLocks = halfway.locks.filter((lock) => lock.target.rowId !== null)
    expect(rowLocks).toEqual([
      { session: 'A', target: { table: 'accounts', rowId: 1 }, mode: 'X' },
      { session: 'B', target: { table: 'accounts', rowId: 2 }, mode: 'X' },
    ])
  })
})

describe('demo commands', () => {
  it('play every step at the chosen level for both sessions', () => {
    const demo = TX_DEMOS[0]
    if (!demo) throw new Error('No demos')
    const commands = demoCommands(demo, 'serializable')
    expect(commands.slice(0, 2)).toEqual([
      { kind: 'level', session: 'A', level: 'serializable' },
      { kind: 'level', session: 'B', level: 'serializable' },
    ])
    expect(commands).toHaveLength(demo.steps.length + 2)
  })

  it('replay to the same snapshot every time', () => {
    expect(play('deadlock', 'repeatable-read')).toEqual(play('deadlock', 'repeatable-read'))
  })
})
