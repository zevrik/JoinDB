import type { SourceRows, Step } from '../../engine/query/types'
import type { SourceSnapshot } from '../../workers/queryProtocol'
import { formatCount } from './format'

/** Rows are numbered from 1 on screen, like the # column. */
const rowLabel = (alias: string, rowId: number) => `${alias} #${formatCount(rowId + 1)}`

function rowsLabel(rows: SourceRows, sources: readonly SourceSnapshot[]): string {
  return rows
    .map((rowId, source) => {
      const alias = sources[source]?.alias ?? '?'
      return rowId < 0 ? `no ${alias} row` : rowLabel(alias, rowId)
    })
    .join(' + ')
}

/** One plain sentence for the step that just ran, read out to screen readers too. */
export function describeStep(step: Step, sources: readonly SourceSnapshot[]): string {
  switch (step.type) {
    case 'scan':
      return `Read ${rowLabel(step.table, step.rowId)}`
    case 'match':
      return step.right < 0
        ? `No match, so LEFT JOIN keeps ${rowsLabel(step.rows, sources)}`
        : `ON matched ${rowsLabel(step.rows, sources)}`
    case 'filter': {
      const clause = step.node === 'filter:having' ? 'HAVING' : 'WHERE'
      return `${clause} ${step.passed ? 'kept' : 'dropped'} ${rowsLabel(step.rows, sources)}`
    }
    case 'emit':
      return `Sent result row ${formatCount(step.rowId + 1)}`
    case 'probe':
      return `Searched ${step.index} for ${typeof step.key === 'string' ? `'${step.key}'` : String(step.key)}`
  }
}
