import nodeSqlParser from 'node-sql-parser/build/postgresql.js'

/** One parser for the whole engine. The PostgreSQL-only build is a fraction of the full one. */
export const sqlParser = new nodeSqlParser.Parser()

export const PARSER_OPTIONS = { database: 'PostgresQL' } as const

export type SqlParseError = {
  message: string
  /** 1-based line of the problem, when the parser knows it. */
  line: number | null
}

export function toParseError(caught: unknown): SqlParseError {
  const error = asRecord(caught)
  const location = asRecord(asRecord(error?.location)?.start)
  const line = typeof location?.line === 'number' ? location.line : null
  const message = asString(error?.message) ?? 'Could not parse the SQL.'
  return { message: shortenParserMessage(message), line }
}

/** The parser lists every token it expected; keep the message readable. */
function shortenParserMessage(message: string): string {
  const found = /but (.+) found\.?$/.exec(message)
  return found ? `Unexpected ${found[1]}.` : message
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

export function asString(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null
}
