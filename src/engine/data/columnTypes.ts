/** What kind of values a SQL type holds, loosely, as SQLite's type affinity does. */
export type TypeAffinity =
  'integer' | 'decimal' | 'boolean' | 'date' | 'timestamp' | 'uuid' | 'text'

export function typeAffinity(dataType: string): TypeAffinity {
  const type = dataType.toUpperCase()
  if (type.includes('INTERVAL') || type.includes('POINT')) return 'text'
  if (type.includes('BOOL')) return 'boolean'
  if (type.includes('UUID')) return 'uuid'
  if (type.includes('TIMESTAMP') || type.includes('DATETIME')) return 'timestamp'
  if (/^DATE\b/.test(type)) return 'date'
  if (/\b(BIG|SMALL|TINY|MEDIUM)?INT(EGER)?\d*\b|SERIAL/.test(type)) return 'integer'
  if (/DEC|NUMERIC|REAL|FLOAT|DOUBLE|MONEY/.test(type)) return 'decimal'
  return 'text'
}

export function isNumericAffinity(affinity: TypeAffinity): boolean {
  return affinity === 'integer' || affinity === 'decimal'
}
