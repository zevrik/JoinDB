import type { Value } from '../../engine/data/types'
import { joinKey } from '../../engine/query/joinKeys'
import type { PlanNode, Step } from '../../engine/query/types'

/** Few enough buckets to draw side by side, enough that keys spread out. */
export const BUCKET_COUNT = 8
/** Rows drawn per bucket before the rest are counted as "+n". */
export const BUCKET_ROWS = 6
/** Rows drawn per sorted lane, around the merge pointer. */
export const LANE_ROWS = 24

/** How an entry of the join view looks now: one colour language, plus "current". */
export type EntryTone = 'idle' | 'scanned' | 'matched' | 'discarded'

export type BucketEntry = { rowId: number; key: Value; tone: EntryTone }

export type HashView = {
  kind: 'hash'
  level: number
  /** The hash table's name, e.g. hash(o.customer_id), once a probe has named it. */
  name: string | null
  buckets: { entries: BucketEntry[]; hidden: number; probed: boolean }[]
  built: number
  /** The outer row's key being looked up, and the bucket it lands in (null for a NULL key). */
  probe: { key: Value; bucket: number | null } | null
}

/** `current` marks the walk's pointer. */
export type LaneEntry = { id: number; key: Value; tone: EntryTone; current: boolean }

export type Lane = {
  /** Rows on this side; the lane draws only the first ones the engine recorded. */
  count: number
  entries: LaneEntry[]
  /** Entries left out of the drawing before and after the window. */
  before: number
  after: number
}

export type MergeView = {
  kind: 'merge'
  level: number
  /** Null until the inputs are read and sorted. */
  outer: Lane | null
  inner: Lane | null
}

export type JoinView = HashView | MergeView

/** FNV-1a over the normalised join key, so values SQL calls equal share a bucket. */
export function bucketOf(value: Value): number | null {
  const key = joinKey(value)
  if (key === null) return null
  const text = `${typeof key}:${key}`
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash % BUCKET_COUNT
}

function levelOf(node: string): number {
  const level = Number(node.split(':')[1])
  return Number.isInteger(level) ? level : -1
}

/** The join a step belongs to, if it is part of a hash or merge join. */
function joinLevelOf(step: Step, algorithms: Map<number, 'hash' | 'merge'>): number | null {
  const level = levelOf(step.node)
  if (step.type === 'build') return algorithms.get(level) === 'hash' ? level : null
  if (!step.node.startsWith('join:')) return null
  return algorithms.has(level) ? level : null
}

/**
 * What the hash table or the two sorted lanes look like after `position` steps. Shows the join the
 * latest step belongs to, or the first hash or merge join before any of its steps. Null when every
 * join is a nested loop.
 */
export function joinViewAt(
  steps: readonly Step[],
  plan: readonly PlanNode[],
  position: number,
): JoinView | null {
  const algorithms = new Map<number, 'hash' | 'merge'>()
  for (const node of plan) {
    if (node.kind === 'join' && (node.algorithm === 'hash' || node.algorithm === 'merge')) {
      algorithms.set(levelOf(node.id), node.algorithm)
    }
  }
  if (algorithms.size === 0) return null

  const end = Math.min(position, steps.length)
  let level: number | null = null
  for (let index = end - 1; index >= 0 && level === null; index -= 1) {
    const step = steps[index]
    if (step) level = joinLevelOf(step, algorithms)
  }
  level ??= Math.min(...algorithms.keys())
  const seen = steps.slice(0, end)
  return algorithms.get(level) === 'hash' ? hashView(seen, level) : mergeView(seen, level)
}

function hashView(steps: readonly Step[], level: number): HashView {
  const rows: BucketEntry[][] = Array.from({ length: BUCKET_COUNT }, () => [])
  let name: string | null = null
  let built = 0
  let probe: HashView['probe'] = null
  let matched = new Set<number>()
  let lastBuilt: number | null = null

  for (const step of steps) {
    if (step.type === 'build' && levelOf(step.node) === level) {
      built += 1
      lastBuilt = step.rowId
      const bucket = bucketOf(step.key)
      if (bucket !== null) rows[bucket]?.push({ rowId: step.rowId, key: step.key, tone: 'idle' })
    } else if (step.type === 'probe' && step.node === `join:${level}`) {
      name = step.index
      lastBuilt = null
      probe = { key: step.key, bucket: bucketOf(step.key) }
      matched = new Set()
    } else if (step.type === 'match' && step.node === `join:${level}` && step.right >= 0) {
      matched.add(step.right)
    }
  }

  const last = steps.at(-1)
  const buildingNow = last?.type === 'build' && levelOf(last.node) === level
  const buckets = rows.map((entries, bucket) => {
    const probed = probe !== null && probe.bucket === bucket
    const toned = entries.map((entry): BucketEntry => {
      if (buildingNow && entry.rowId === lastBuilt) return { ...entry, tone: 'scanned' }
      if (!probed) return entry
      // Rows filed under the probed bucket are checked: they match, or were a hash collision.
      return { ...entry, tone: matched.has(entry.rowId) ? 'matched' : 'scanned' }
    })
    // Keep the rows that matter in view when a bucket is too full to draw.
    const ordered = probed
      ? [...toned.filter((e) => e.tone === 'matched'), ...toned.filter((e) => e.tone !== 'matched')]
      : buildingNow && lastBuilt !== null && toned.length > BUCKET_ROWS
        ? toned.slice(-BUCKET_ROWS)
        : toned
    return {
      entries: ordered.slice(0, BUCKET_ROWS),
      hidden: Math.max(0, toned.length - BUCKET_ROWS),
      probed,
    }
  })
  return { kind: 'hash', level, name, buckets, built, probe }
}

function mergeView(steps: readonly Step[], level: number): MergeView {
  const node = `join:${level}`
  let outerSort: Extract<Step, { type: 'sort' }> | null = null
  let innerSort: Extract<Step, { type: 'sort' }> | null = null
  let outerAt: number | null = null
  let innerAt: number | null = null
  const outerMatched = new Set<number>()
  const innerMatched = new Set<number>()

  for (const step of steps) {
    if (step.node !== node) continue
    if (step.type === 'sort') {
      if (step.side === 'outer') outerSort = step
      else innerSort = step
    } else if (step.type === 'match') {
      outerAt = step.left
      if (step.right >= 0) {
        innerAt = step.right
        outerMatched.add(step.left)
        innerMatched.add(step.right)
      }
    }
  }

  return {
    kind: 'merge',
    level,
    outer: outerSort && lane(outerSort, outerAt, outerMatched),
    inner: innerSort && lane(innerSort, innerAt, innerMatched),
  }
}

/** One sorted side: rows the walk passed without a match are discarded, matched ones stay green. */
function lane(
  sort: Extract<Step, { type: 'sort' }>,
  at: number | null,
  matched: ReadonlySet<number>,
): Lane {
  const pointer = at === null ? -1 : sort.order.indexOf(at)
  const all = sort.order.map((id, index): LaneEntry => {
    const current = index === pointer
    const tone: EntryTone = matched.has(id)
      ? 'matched'
      : current
        ? 'scanned'
        : index < pointer
          ? 'discarded'
          : 'idle'
    return { id, key: sort.keys[index] ?? null, tone, current }
  })
  const start = Math.max(0, Math.min(pointer - Math.floor(LANE_ROWS / 3), all.length - LANE_ROWS))
  const entries = all.slice(start, start + LANE_ROWS)
  return {
    count: sort.count,
    entries,
    before: start,
    after: sort.count - start - entries.length,
  }
}
