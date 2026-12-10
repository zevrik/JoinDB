/**
 * Splits SQL text at the semicolons between statements, keeping each statement's own text for the
 * session log. Semicolons inside quotes and comments do not split.
 */
export function splitStatements(sql: string): string[] {
  const statements: string[] = []
  let current = ''
  let index = 0
  while (index < sql.length) {
    const char = sql[index] ?? ''
    const next = sql[index + 1] ?? ''
    if (char === "'" || char === '"') {
      const end = closingQuote(sql, index, char)
      current += sql.slice(index, end)
      index = end
    } else if (char === '-' && next === '-') {
      const end = sql.indexOf('\n', index)
      index = end === -1 ? sql.length : end
    } else if (char === '/' && next === '*') {
      const end = sql.indexOf('*/', index + 2)
      index = end === -1 ? sql.length : end + 2
      current += ' '
    } else if (char === ';') {
      statements.push(current)
      current = ''
      index += 1
    } else {
      current += char
      index += 1
    }
  }
  statements.push(current)
  return statements.map((statement) => statement.trim()).filter((statement) => statement !== '')
}

/** The index just past the quote that closes the one at `start`; a doubled quote is an escape. */
function closingQuote(sql: string, start: number, quote: string): number {
  let index = start + 1
  while (index < sql.length) {
    if (sql[index] === quote) {
      if (sql[index + 1] === quote) index += 2
      else return index + 1
    } else index += 1
  }
  return sql.length
}
