import { useMemo } from 'react'
import type { IndexDef } from '../../engine/index/types'
import type { Schema } from '../../engine/schema/types'
import type { QueryJobResult } from '../../workers/queryProtocol'
import { IndexBoard, IndexCostList, indexStore, useIndexStore, type BoardTable } from '../index-lab'

type TheaterIndexesProps = {
  schema: Schema
  /** The latest run: its tables are the ones worth indexing. */
  result: QueryJobResult | null
  /** Runs the last query again on the new set of indexes. */
  onChange: () => void
}

/** The Index Lab beside the query: place indexes on the query's tables and see what they cost. */
export function TheaterIndexes({ schema, result, onChange }: TheaterIndexesProps) {
  const indexes = useIndexStore((s) => s.indexes)

  const tables = useMemo<BoardTable[]>(() => {
    const ids = [...new Set(result?.sources.map((source) => source.tableId) ?? [])]
    return ids.flatMap((id) => {
      const table = schema.tables.find((candidate) => candidate.id === id)
      return table ? [{ id: table.id, name: table.name, columns: table.columns }] : []
    })
  }, [schema, result])

  const used = useMemo<IndexDef[]>(
    () => (result?.indexes ?? []).filter((report) => report.used),
    [result],
  )

  return (
    <>
      <IndexBoard
        tables={tables}
        indexes={indexes}
        used={used}
        onAdd={(index) => {
          indexStore.getState().addIndex(index)
          onChange()
        }}
        onRemove={(index) => {
          indexStore.getState().removeIndex(index)
          onChange()
        }}
      />
      <IndexCostList reports={result?.indexes ?? []} />
    </>
  )
}
