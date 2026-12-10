import { NormalizeError, type Fd } from './types'

/** Above this many columns, finding keys and projecting dependencies gets too slow to do exactly. */
export const MAX_ATTRIBUTES = 16

const ARROW = /->|→|=>/

/**
 * Reads one dependency per line, such as `zip -> city, state` or `student_id, course_id -> grade`.
 * Blank lines and `--` comments are skipped. Column names are matched to `attributes` ignoring case.
 */
export function parseFds(text: string, attributes: readonly string[]): Fd[] {
  const byLower = new Map(attributes.map((name) => [name.toLowerCase(), name]))
  const fds: Fd[] = []
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1
    const content = raw.replace(/--.*$/, '').trim()
    if (content === '') return
    const parts = content.split(ARROW)
    if (parts.length !== 2) {
      throw new NormalizeError('Write each dependency as columns -> columns.', line)
    }
    const side = (part: string, which: string) => {
      const names = part
        .split(',')
        .map((name) => name.trim())
        .filter((name) => name !== '')
      if (names.length === 0) throw new NormalizeError(`The ${which} side is empty.`, line)
      return names.map((name) => {
        const found = byLower.get(name.toLowerCase())
        if (!found) throw new NormalizeError(`There is no column ${name}.`, line)
        return found
      })
    }
    fds.push({
      lhs: unique(side(parts[0] ?? '', 'left')),
      rhs: unique(side(parts[1] ?? '', 'right')),
    })
  })
  return fds
}

export function formatFd(fd: Fd): string {
  return `${fd.lhs.join(', ')} -> ${fd.rhs.join(', ')}`
}

function unique(names: readonly string[]): string[] {
  return [...new Set(names)]
}

/** Every column the given columns determine, themselves included. */
export function closure(attributes: Iterable<string>, fds: readonly Fd[]): Set<string> {
  const result = new Set(attributes)
  let grew = true
  while (grew) {
    grew = false
    for (const fd of fds) {
      if (fd.lhs.every((name) => result.has(name))) {
        for (const name of fd.rhs) {
          if (!result.has(name)) {
            result.add(name)
            grew = true
          }
        }
      }
    }
  }
  return result
}

export function isSuperkey(
  attributes: Iterable<string>,
  relation: readonly string[],
  fds: readonly Fd[],
): boolean {
  const reached = closure(attributes, fds)
  return relation.every((name) => reached.has(name))
}

const fdKey = (fd: Fd) => `${[...fd.lhs].sort().join(',')}>${[...fd.rhs].sort().join(',')}`

/**
 * An equivalent set with one column on each right side, no extra columns on any left side, and no
 * dependency that follows from the others.
 */
export function minimalCover(fds: readonly Fd[]): Fd[] {
  let cover: Fd[] = []
  const seen = new Set<string>()
  for (const fd of fds) {
    for (const name of fd.rhs) {
      if (fd.lhs.includes(name)) continue
      const single = { lhs: unique(fd.lhs), rhs: [name] }
      if (!seen.has(fdKey(single))) {
        seen.add(fdKey(single))
        cover.push(single)
      }
    }
  }

  cover = cover.map((fd) => {
    let lhs = [...fd.lhs]
    for (const name of fd.lhs) {
      if (lhs.length < 2) break
      const without = lhs.filter((other) => other !== name)
      if (fd.rhs.every((target) => closure(without, cover).has(target))) lhs = without
    }
    return { lhs, rhs: fd.rhs }
  })

  const deduped = new Map(cover.map((fd) => [fdKey(fd), fd]))
  cover = [...deduped.values()]
  for (const fd of [...cover]) {
    const others = cover.filter((other) => other !== fd)
    if (fd.rhs.every((target) => closure(fd.lhs, others).has(target))) cover = others
  }
  return cover
}

/** Dependencies with the same left side merged into one, for display. */
export function groupFds(fds: readonly Fd[]): Fd[] {
  const groups = new Map<string, { lhs: readonly string[]; rhs: string[] }>()
  for (const fd of fds) {
    const key = [...fd.lhs].sort().join(',')
    const group = groups.get(key)
    if (group) group.rhs.push(...fd.rhs.filter((name) => !group.rhs.includes(name)))
    else groups.set(key, { lhs: fd.lhs, rhs: [...fd.rhs] })
  }
  return [...groups.values()]
}

function* subsets<T>(items: readonly T[], size: number, start = 0): Generator<T[]> {
  if (size === 0) {
    yield []
    return
  }
  for (let index = start; index <= items.length - size; index += 1) {
    const first = items[index]
    if (first === undefined) continue
    for (const rest of subsets(items, size - 1, index + 1)) yield [first, ...rest]
  }
}

function checkSize(relation: readonly string[]): void {
  if (relation.length > MAX_ATTRIBUTES) {
    throw new NormalizeError(
      `This table has ${relation.length} columns; the helper works on up to ${MAX_ATTRIBUTES}.`,
    )
  }
}

/** Every candidate key: the smallest column sets that determine the whole relation. */
export function candidateKeys(relation: readonly string[], fds: readonly Fd[]): string[][] {
  checkSize(relation)
  const onRight = new Set(fds.flatMap((fd) => fd.rhs))
  const onLeft = new Set(fds.flatMap((fd) => fd.lhs))
  // A column no dependency produces must be in every key; one only ever produced is in none.
  const core = relation.filter((name) => !onRight.has(name))
  const optional = relation.filter((name) => onRight.has(name) && onLeft.has(name))
  if (isSuperkey(core, relation, fds)) return [core]

  const keys: string[][] = []
  for (let size = 1; size <= optional.length; size += 1) {
    for (const extra of subsets(optional, size)) {
      const candidate = [...core, ...extra]
      if (keys.some((key) => key.every((name) => candidate.includes(name)))) continue
      if (isSuperkey(candidate, relation, fds)) keys.push(order(candidate, relation))
    }
  }
  return keys
}

/** Columns in the relation's own order. */
export function order(names: Iterable<string>, relation: readonly string[]): string[] {
  const wanted = new Set(names)
  return relation.filter((name) => wanted.has(name))
}

/**
 * The dependencies that hold among just these columns, as a minimal cover. A split table keeps
 * the dependencies its columns imply, including ones that went through columns it lost.
 */
export function projectFds(relation: readonly string[], fds: readonly Fd[]): Fd[] {
  checkSize(relation)
  const inside = new Set(relation)
  if (fds.every((fd) => [...fd.lhs, ...fd.rhs].every((name) => inside.has(name)))) {
    return minimalCover(fds)
  }
  // Only columns on some left side can make a closure grow, so only their subsets matter.
  const sources = relation.filter((name) => fds.some((fd) => fd.lhs.includes(name)))
  // Smallest left sides first: a column a smaller set already reaches needs no larger one, and a
  // set holding a superkey adds nothing at all. This keeps the result small enough to minimise.
  const reachedBy = new Map<string, string[][]>()
  const superkeys: string[][] = []
  const projected: Fd[] = []
  const within = (part: readonly string[], whole: ReadonlySet<string>) =>
    part.every((name) => whole.has(name))
  for (let size = 1; size <= sources.length; size += 1) {
    for (const lhs of subsets(sources, size)) {
      const own = new Set(lhs)
      if (superkeys.some((key) => within(key, own))) continue
      const reach = closure(lhs, fds)
      const rhs = relation.filter(
        (name) =>
          reach.has(name) &&
          !own.has(name) &&
          !(reachedBy.get(name) ?? []).some((smaller) => within(smaller, own)),
      )
      for (const name of rhs) reachedBy.set(name, [...(reachedBy.get(name) ?? []), lhs])
      if (rhs.length > 0) projected.push({ lhs, rhs })
      if (relation.every((name) => reach.has(name))) superkeys.push(lhs)
    }
  }
  return minimalCover(projected)
}

/**
 * Dependencies a decomposition can no longer enforce: those that do not follow from what each
 * table can check on its own.
 */
export function lostDependencies(
  fds: readonly Fd[],
  relations: readonly (readonly string[])[],
): Fd[] {
  return minimalCover(fds).filter((fd) => {
    const reached = new Set(fd.lhs)
    let grew = true
    while (grew) {
      grew = false
      for (const relation of relations) {
        const local = relation.filter((name) => reached.has(name))
        for (const name of closure(local, fds)) {
          if (relation.includes(name) && !reached.has(name)) {
            reached.add(name)
            grew = true
          }
        }
      }
    }
    return !fd.rhs.every((name) => reached.has(name))
  })
}
