/**
 * Ids, names and settings come from users (and later from share links), so a lookup must never
 * land on something inherited from Object.prototype, such as `toString` or `__proto__`.
 */

/** `record[key]`, but only when the record itself holds that key. */
export function ownEntry<T>(record: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined
}

/** A record without a prototype: any id is a plain key in it, even `__proto__`. */
export function emptyRecord<T>(): Record<string, T> {
  return Object.create(null) as Record<string, T>
}
