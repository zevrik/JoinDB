import type { IsolationLevel, SessionId, TxCommand, TxTableInput } from './types'

export type TxDemoId = 'dirty-read' | 'non-repeatable-read' | 'deadlock'

export type TxDemoStep = { session: SessionId; sql: string; note: string }

export type TxDemo = {
  id: TxDemoId
  title: string
  summary: string
  steps: readonly TxDemoStep[]
  /** What the chosen isolation level should make happen. The tests hold the engine to these. */
  predictions: Record<IsolationLevel, string>
}

/** Every demo starts from this small table, so the numbers in the notes always match. */
export const DEMO_TABLE: TxTableInput = {
  name: 'accounts',
  columns: ['id', 'owner', 'balance'],
  rows: [
    [1, 'Ana', 100],
    [2, 'Ben', 50],
    [3, 'Chen', 75],
  ],
}

const SEES_CHANGE =
  "B's update goes through at once, so A's second read says 150 where the first said 100."

const DEADLOCK =
  'A waits for B on row 2, then B waits for A on row 1: a cycle. B is rolled back and A finishes. ' +
  'Every level ends this way, because writes always take X locks.'

export const TX_DEMOS: readonly TxDemo[] = [
  {
    id: 'dirty-read',
    title: 'Dirty read',
    summary: 'Can A see a change B has not committed?',
    steps: [
      { session: 'B', sql: 'BEGIN', note: 'B opens a transaction.' },
      {
        session: 'B',
        sql: 'UPDATE accounts SET balance = balance - 40 WHERE id = 1',
        note: "B takes 40 from Ana's account but does not commit. B now holds an X lock on row 1.",
      },
      { session: 'A', sql: 'BEGIN', note: 'A opens a transaction.' },
      {
        session: 'A',
        sql: 'SELECT owner, balance FROM accounts WHERE id = 1',
        note: "A reads Ana's balance while B's change is still open.",
      },
      { session: 'B', sql: 'ROLLBACK', note: 'B changes its mind and rolls back.' },
      { session: 'A', sql: 'COMMIT', note: 'A finishes.' },
    ],
    predictions: {
      'read-uncommitted':
        'A reads 60 at once: a balance B never committed. After B rolls back, that value never existed.',
      'read-committed': "A's read waits for B's X lock. After B rolls back, A reads the real 100.",
      'repeatable-read': "A's read waits for B's X lock. After B rolls back, A reads the real 100.",
      serializable:
        'A waits to lock the table while B is writing. After B rolls back, A reads 100.',
    },
  },
  {
    id: 'non-repeatable-read',
    title: 'Non-repeatable read',
    summary: 'Does reading the same row twice give the same answer?',
    steps: [
      { session: 'A', sql: 'BEGIN', note: 'A opens a transaction.' },
      {
        session: 'A',
        sql: 'SELECT owner, balance FROM accounts WHERE id = 1',
        note: "A reads Ana's balance: 100.",
      },
      {
        session: 'B',
        sql: 'UPDATE accounts SET balance = balance + 50 WHERE id = 1',
        note: 'B adds 50 to the same row and commits straight away.',
      },
      {
        session: 'A',
        sql: 'SELECT owner, balance FROM accounts WHERE id = 1',
        note: 'A reads the same row again.',
      },
      { session: 'A', sql: 'COMMIT', note: 'A finishes.' },
    ],
    predictions: {
      'read-uncommitted': SEES_CHANGE,
      'read-committed': SEES_CHANGE,
      'repeatable-read':
        'A keeps its S lock on row 1, so B waits. A reads 100 both times; B adds 50 once A commits.',
      serializable:
        'A holds an S lock on the whole table, so B waits. A reads 100 both times; B adds 50 once A commits.',
    },
  },
  {
    id: 'deadlock',
    title: 'Deadlock',
    summary: 'Two transfers lock the same two rows in opposite order.',
    steps: [
      { session: 'A', sql: 'BEGIN', note: 'A starts a transfer from Ana to Ben.' },
      { session: 'B', sql: 'BEGIN', note: 'B starts a transfer from Ben to Ana.' },
      {
        session: 'A',
        sql: 'UPDATE accounts SET balance = balance - 10 WHERE id = 1',
        note: 'A takes 10 from Ana and holds an X lock on row 1.',
      },
      {
        session: 'B',
        sql: 'UPDATE accounts SET balance = balance - 10 WHERE id = 2',
        note: 'B takes 10 from Ben and holds an X lock on row 2.',
      },
      {
        session: 'A',
        sql: 'UPDATE accounts SET balance = balance + 10 WHERE id = 2',
        note: 'A wants row 2 to pay Ben, but B holds it. A waits.',
      },
      {
        session: 'B',
        sql: 'UPDATE accounts SET balance = balance + 10 WHERE id = 1',
        note: 'B wants row 1 to pay Ana, but A holds it. Each now waits for the other.',
      },
      { session: 'A', sql: 'COMMIT', note: 'A commits its transfer.' },
    ],
    predictions: {
      'read-uncommitted': DEADLOCK,
      'read-committed': DEADLOCK,
      'repeatable-read': DEADLOCK,
      serializable: DEADLOCK,
    },
  },
]

/** The commands that play a demo's first `count` steps, with both sessions at `level`. */
export function demoCommands(
  demo: TxDemo,
  level: IsolationLevel,
  count = demo.steps.length,
): TxCommand[] {
  return [
    { kind: 'level', session: 'A', level },
    { kind: 'level', session: 'B', level },
    ...demo.steps
      .slice(0, count)
      .map((step): TxCommand => ({ kind: 'run', session: step.session, sql: step.sql })),
  ]
}
