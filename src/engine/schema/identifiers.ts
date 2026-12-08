const PLAIN_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/

/** Words that must be quoted to be used as table or column names. Not exhaustive: the common ones. */
const RESERVED = new Set([
  'all',
  'and',
  'as',
  'by',
  'check',
  'column',
  'constraint',
  'create',
  'default',
  'delete',
  'distinct',
  'drop',
  'foreign',
  'from',
  'group',
  'having',
  'in',
  'index',
  'insert',
  'into',
  'is',
  'join',
  'key',
  'like',
  'limit',
  'not',
  'null',
  'on',
  'or',
  'order',
  'primary',
  'references',
  'select',
  'set',
  'table',
  'to',
  'union',
  'unique',
  'update',
  'user',
  'values',
  'where',
])

/** Returns the identifier as SQL, double-quoting it only when it needs quotes. */
export function quoteIdentifier(name: string): string {
  if (PLAIN_IDENTIFIER.test(name) && !RESERVED.has(name.toLowerCase())) return name
  return `"${name.replaceAll('"', '""')}"`
}

/** Identifiers compare case-insensitively, as unquoted SQL identifiers do. */
export function sameIdentifier(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase()
}
