import { describe, expect, it } from 'vitest'
import { parseTxStatement } from './parseTxStatement'
import { splitStatements } from './splitStatements'

const TABLES = [{ name: 'accounts', columns: ['id', 'owner', 'balance'] }]
const parse = (sql: string) => parseTxStatement(sql, TABLES)

describe('splitStatements', () => {
  it('splits at semicolons outside quotes and comments', () => {
    expect(
      splitStatements("BEGIN; UPDATE t SET a = 'x;y' -- not; here\n WHERE id = 1;; /* ; */ COMMIT"),
    ).toEqual(['BEGIN', "UPDATE t SET a = 'x;y' \n WHERE id = 1", 'COMMIT'])
  })

  it('keeps doubled quotes inside a string', () => {
    expect(splitStatements("SELECT 'it''s; fine'")).toEqual(["SELECT 'it''s; fine'"])
  })
})

describe('parseTxStatement', () => {
  it('reads transaction control', () => {
    expect(parse('BEGIN')).toEqual({ kind: 'begin' })
    expect(parse('START TRANSACTION')).toEqual({ kind: 'begin' })
    expect(parse('commit')).toEqual({ kind: 'commit' })
    expect(parse('ROLLBACK')).toEqual({ kind: 'rollback' })
  })

  it('binds columns by position, ignoring case', () => {
    expect(parse('UPDATE Accounts SET BALANCE = balance + 1 WHERE id = 2')).toMatchObject({
      kind: 'update',
      table: 'accounts',
      set: [{ column: 2, value: { kind: 'arithmetic' } }],
      where: { kind: 'compare', left: { kind: 'column', columnId: '0' } },
    })
  })

  it('labels selected columns by name, alias or expression', () => {
    const statement = parse('SELECT a.owner, balance * 2 AS twice, id + 1 FROM accounts a')
    expect(statement.kind === 'select' && statement.columns.map((c) => c.label)).toEqual([
      'owner',
      'twice',
      'id + 1',
    ])
  })

  it('fills unlisted INSERT columns with NULL', () => {
    expect(parse("INSERT INTO accounts (owner, id) VALUES ('Dee', 4)")).toEqual({
      kind: 'insert',
      table: 'accounts',
      rows: [
        [
          { kind: 'literal', value: 4 },
          { kind: 'literal', value: 'Dee' },
          { kind: 'literal', value: null },
        ],
      ],
    })
  })

  it.each([
    ['SELECT * FROM missing', /Unknown table missing/],
    ['SELECT nope FROM accounts', /no column nope/],
    ['SELECT * FROM accounts a JOIN accounts b ON a.id = b.id', /no joins/],
    ['SELECT COUNT(*) FROM accounts', /Aggregates/],
    ['SELECT * FROM accounts ORDER BY id', /table order/],
    ['INSERT INTO accounts VALUES (1, 2)', /3 values/],
    ['INSERT INTO accounts VALUES (id, 1, 2)', /VALUES cannot refer/],
    ['CREATE TABLE x (id INT)', /The playground runs/],
    ['SELEC 1', /./],
  ])('explains what is wrong with %s', (sql, message) => {
    expect(() => parse(sql)).toThrow(message)
  })
})
