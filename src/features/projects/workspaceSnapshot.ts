import { EMPTY_SCHEMA } from '../../engine/schema/types'
import {
  DEFAULT_PROJECT_NAME,
  SNAPSHOT_VERSION,
  type ProjectSnapshot,
} from '../../lib/projectSnapshot'
import { compareStore, MIN_QUERIES, withSlots } from '../compare'
import { dataStore, randomSeed } from '../data'
import { indexStore } from '../index-lab'
import { optimizerStore } from '../optimizer'
import { schemaStore } from '../schema'
import { theaterStore } from '../theater'

/**
 * Reads the open workspace into a snapshot. This module pulls in every feature's store, so the
 * project menu loads it only when the user saves, shares or opens something.
 */
export function captureWorkspace(name: string): ProjectSnapshot {
  const { schema, positions } = schemaStore.getState()
  const { seed, rowCounts, generators } = dataStore.getState()
  const theater = theaterStore.getState()
  const compare = compareStore.getState().queries
  return {
    version: SNAPSHOT_VERSION,
    name,
    schema,
    positions,
    data: { seed, rowCounts, generators },
    indexes: indexStore.getState().indexes,
    queries: {
      theater: theater.sql,
      joinAlgorithm: theater.joinAlgorithm,
      compare: compare ? compare.map((query) => query.sql) : null,
      optimizer: optimizerStore.getState().sql,
    },
  }
}

/** Replaces the whole workspace with a snapshot. Results of earlier runs are cleared. */
export function applySnapshot(snapshot: ProjectSnapshot): void {
  const { schema, positions, data, indexes, queries } = snapshot
  schemaStore.getState().replaceSchema(schema, positions)
  dataStore.setState({ ...data, selectedTableId: null })
  indexStore.setState({ indexes })
  theaterStore.setState({
    ...theaterStore.getInitialState(),
    sql: queries.theater,
    joinAlgorithm: queries.joinAlgorithm,
  })
  compareStore.setState({
    ...compareStore.getInitialState(),
    queries:
      queries.compare && queries.compare.length >= MIN_QUERIES ? withSlots(queries.compare) : null,
  })
  optimizerStore.setState({ ...optimizerStore.getInitialState(), sql: queries.optimizer })
}

/** Calls `listener` whenever anything a snapshot holds may have changed. */
export function subscribeWorkspace(listener: () => void): () => void {
  const stores = [schemaStore, dataStore, indexStore, theaterStore, compareStore, optimizerStore]
  const unsubscribes = stores.map((store) => store.subscribe(listener))
  return () => unsubscribes.forEach((unsubscribe) => unsubscribe())
}

/** A blank workspace with a fresh seed, for "New project". */
export function emptySnapshot(name = DEFAULT_PROJECT_NAME): ProjectSnapshot {
  return {
    version: SNAPSHOT_VERSION,
    name,
    schema: EMPTY_SCHEMA,
    positions: {},
    data: { seed: randomSeed(), rowCounts: {}, generators: {} },
    indexes: [],
    queries: { theater: null, joinAlgorithm: 'nested', compare: null, optimizer: null },
  }
}
