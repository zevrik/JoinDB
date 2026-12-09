import type { Value } from '../data/types'
import type { ArithmeticOp, ComparisonOp } from './types'

/**
 * SQL value semantics. Results are cross-checked against SQLite, so where PostgreSQL and SQLite
 * differ these follow SQLite: booleans are 1 and 0, NULL sorts first, LIKE ignores ASCII case,
 * division by zero gives NULL.
 */

/** SQL's three-valued logic: true, false, or unknown (null). */
export type Truth = boolean | null

const NUMERIC_TEXT = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/

/** True for text that SQL compares as a number, such as '42' or ' 1.5e3 '. */
export function isNumericText(text: string): boolean {
  return NUMERIC_TEXT.test(text)
}

function asNumberish(value: Value): string | number | null {
  return typeof value === 'boolean' ? (value ? 1 : 0) : value
}

/** The truth of a value in WHERE, ON, HAVING, AND, OR and NOT. */
export function toTruth(value: Value): Truth {
  if (value === null) return null
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  return NUMERIC_TEXT.test(value) ? Number(value) !== 0 : false
}

/** Number for arithmetic. Text that is not a number counts as 0, as in SQLite. */
export function toNumeric(value: Value): number | null {
  const v = asNumberish(value)
  if (v === null) return null
  if (typeof v === 'number') return v
  const parsed = Number.parseFloat(v)
  return Number.isFinite(parsed) ? parsed : 0
}

export function toText(value: Value): string | null {
  const v = asNumberish(value)
  return v === null ? null : String(v)
}

/**
 * Compares two non-null values for =, <, > and friends. A number and numeric text compare as
 * numbers, as they do against a numeric column in SQLite; otherwise numbers sort before text.
 */
export function compareNonNull(a: Value, b: Value): number {
  const x = asNumberish(a)
  const y = asNumberish(b)
  if (typeof x === 'number' && typeof y === 'number') return Math.sign(x - y)
  if (typeof x === 'string' && typeof y === 'string') return x < y ? -1 : x > y ? 1 : 0
  if (typeof x === 'number' && typeof y === 'string') {
    return NUMERIC_TEXT.test(y) ? Math.sign(x - Number(y)) : -1
  }
  if (typeof x === 'string' && typeof y === 'number') {
    return NUMERIC_TEXT.test(x) ? Math.sign(Number(x) - y) : 1
  }
  return 0
}

export function compare(op: ComparisonOp, a: Value, b: Value): Truth {
  if (a === null || b === null) return null
  const order = compareNonNull(a, b)
  switch (op) {
    case '=':
      return order === 0
    case '<>':
      return order !== 0
    case '<':
      return order < 0
    case '<=':
      return order <= 0
    case '>':
      return order > 0
    case '>=':
      return order >= 0
  }
}

/** ORDER BY, MIN and MAX order: NULL first, then numbers, then text. No type conversion. */
export function sortCompare(a: Value, b: Value): number {
  const x = asNumberish(a)
  const y = asNumberish(b)
  if (x === null || y === null) return x === y ? 0 : x === null ? -1 : 1
  if (typeof x !== typeof y) return typeof x === 'number' ? -1 : 1
  return x < y ? -1 : x > y ? 1 : 0
}

export function arithmetic(op: ArithmeticOp, a: Value, b: Value): Value {
  const x = toNumeric(a)
  const y = toNumeric(b)
  if (x === null || y === null) return null
  const integers = Number.isInteger(x) && Number.isInteger(y)
  switch (op) {
    case '+':
      return x + y
    case '-':
      return x - y
    case '*':
      return x * y
    case '/':
      if (y === 0) return null
      // Integer division for two integers, as in SQLite and PostgreSQL: 7 / 2 = 3.
      return integers ? Math.trunc(x / y) : x / y
    case '%': {
      // SQLite's % works on integers.
      const divisor = Math.trunc(y)
      return divisor === 0 ? null : Math.trunc(x) % divisor
    }
  }
}

const likeCache = new Map<string, RegExp>()

/** SQL LIKE: % is any run of characters, _ is one character. ASCII case is ignored, as in SQLite. */
export function like(text: string, pattern: string): boolean {
  let regex = likeCache.get(pattern)
  if (!regex) {
    const source = [...pattern]
      .map((char) => (char === '%' ? '[\\s\\S]*' : char === '_' ? '[\\s\\S]' : escapeRegExp(char)))
      .join('')
    regex = new RegExp(`^${source}$`, 'i')
    if (likeCache.size > 500) likeCache.clear()
    likeCache.set(pattern, regex)
  }
  return regex.test(text)
}

function escapeRegExp(char: string): string {
  return /[.*+?^${}()|[\]\\]/.test(char) ? `\\${char}` : char
}
