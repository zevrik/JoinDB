import type { Value } from '../../engine/data/types'
import {
  ISOLATION_LABELS,
  type LockTarget,
  type SessionSnapshot,
  type Wait,
} from '../../engine/tx/types'

export function formatValue(value: Value): string {
  return value === null ? 'NULL' : String(value)
}

export function describeTarget(target: LockTarget): string {
  return target.rowId === null
    ? `the ${target.table} table`
    : `${target.table} row ${String(target.rowId)}`
}

/** A session's state in a few words, for its panel header. */
export function describeSession(session: SessionSnapshot, wait: Wait | undefined): string {
  if (wait) return `Waiting for ${wait.holders.join(' and ')}`
  if (session.transactionLevel === null) return 'No open transaction'
  return `In a transaction · ${ISOLATION_LABELS[session.transactionLevel]}`
}
