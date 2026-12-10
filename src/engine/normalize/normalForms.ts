import { candidateKeys, closure, isSuperkey, order, projectFds } from './fds'
import type { Analysis, Fd, NormalForm, Relation, Violation } from './types'

const list = (names: readonly string[]) => names.join(', ')
const keyText = (key: readonly string[]) => (key.length === 1 ? list(key) : `(${list(key)})`)

/**
 * The smallest part of `start` that still determines `target`, found by dropping columns one at a
 * time, so a partial dependency names exactly the columns it rests on.
 */
function shrink(start: readonly string[], target: string, fds: readonly Fd[]): string[] {
  let lhs = [...start]
  for (const name of start) {
    const without = lhs.filter((other) => other !== name)
    if (without.length > 0 && closure(without, fds).has(target)) lhs = without
  }
  return lhs
}

/**
 * 2NF: no non-key column may depend on part of a key. The check looks at what each key minus one
 * column determines, so a dependency that only follows through another column still counts.
 */
function partialDependencies(
  relation: readonly string[],
  keys: readonly string[][],
  prime: ReadonlySet<string>,
  fds: readonly Fd[],
): Violation[] {
  const found = new Map<string, Violation>()
  for (const key of keys) {
    if (key.length < 2) continue
    for (const dropped of key) {
      const part = key.filter((name) => name !== dropped)
      for (const target of closure(part, fds)) {
        if (prime.has(target) || !relation.includes(target)) continue
        const lhs = order(shrink(part, target, fds), relation)
        const id = `${list(lhs)}>${target}`
        if (found.has(id)) continue
        found.set(id, {
          form: '2NF',
          fd: { lhs, rhs: [target] },
          reason: `${target} depends on ${list(lhs)}, only part of the key ${keyText(key)}.`,
        })
      }
    }
  }
  return [...found.values()]
}

/** Which normal form a relation is in, its keys, and every dependency that stops it going higher. */
export function analyze(relation: Relation, allFds: readonly Fd[]): Analysis {
  const columns = relation.attributes
  const fds = projectFds(columns, allFds)
  const keys = candidateKeys(columns, fds)
  const prime = new Set(keys.flat())
  const violations = partialDependencies(columns, keys, prime, fds)
  const seen = new Set(violations.map((v) => `${list(v.fd.lhs)}>${list(v.fd.rhs)}`))

  for (const fd of fds) {
    if (isSuperkey(fd.lhs, columns, fds)) continue
    const target = fd.rhs[0] ?? ''
    const id = `${list(fd.lhs)}>${target}`
    if (seen.has(id)) continue
    seen.add(id)
    const insideKey = keys.some(
      (key) => key.length > fd.lhs.length && fd.lhs.every((name) => key.includes(name)),
    )
    // Already reported above as a partial dependency.
    if (!prime.has(target) && insideKey) continue
    if (!prime.has(target)) {
      violations.push({
        form: '3NF',
        fd,
        reason: `${target} depends on ${list(fd.lhs)}, which is not a key, so it reaches the key only through ${list(fd.lhs)}.`,
      })
    } else {
      violations.push({
        form: 'BCNF',
        fd,
        reason: `${list(fd.lhs)} determines ${target}, but ${list(fd.lhs)} is not a key.`,
      })
    }
  }

  const has = (form: Violation['form']) => violations.some((v) => v.form === form)
  const form: NormalForm = has('2NF') ? '1NF' : has('3NF') ? '2NF' : has('BCNF') ? '3NF' : 'BCNF'
  return {
    relation,
    fds,
    keys,
    prime: order(prime, columns),
    form,
    violations,
  }
}
