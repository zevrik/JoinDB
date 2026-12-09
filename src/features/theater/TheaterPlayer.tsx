import { useEffect, useMemo, useState } from 'react'
import type { QueryJobResult } from '../../workers/queryProtocol'
import { BeforeAfter } from '../index-lab'
import { CostCounters } from './CostCounters'
import { formatCount } from './format'
import { buildFrames } from './frames'
import { JoinView } from './JoinView'
import { joinViewAt } from './joinState'
import { NodeDetails } from './NodeDetails'
import { flowingEdge, layoutPlan } from './planGraph'
import { PlanTree } from './PlanTree'
import { PlaybackBar } from './PlaybackBar'
import { Stage } from './Stage'
import { stageAt, timelineLength } from './stageView'
import styles from './TheaterPlayer.module.css'
import { theaterStore, useTheaterStore } from './theaterStore'
import { useKeyboardControls } from './useKeyboardControls'
import { usePlayback } from './usePlayback'

type TheaterPlayerProps = {
  result: QueryJobResult
  /** A new id for every run resets the playback. */
  runId: number
  /** Whether this run should play from step 1 rather than open on its final state. */
  autoplay: boolean
}

/** Plays one run's recorded steps: plan tree, counters, tables and the timeline. */
export function TheaterPlayer({ result, runId, autoplay }: TheaterPlayerProps) {
  const total = timelineLength(result)
  const frames = useMemo(
    () =>
      buildFrames(
        result.steps,
        result.sources.map((source) => source.alias),
      ),
    [result],
  )
  const graph = useMemo(() => layoutPlan(result.plan), [result.plan])

  // A run plays once when it arrives; switching tabs and back shows where it ended.
  const playedRunId = useTheaterStore((s) => s.playedRunId)
  useEffect(() => theaterStore.getState().markPlayed(runId), [runId])
  const playback = usePlayback(total, { id: runId, autoplay: autoplay && playedRunId !== runId })
  useKeyboardControls(playback)
  const view = stageAt(result, frames, playback.position)

  const joinView = useMemo(
    () => joinViewAt(result.steps, result.plan, playback.position),
    [result, playback.position],
  )
  const stayedNested = useMemo(
    () =>
      result.joinAlgorithm === 'nested'
        ? []
        : result.plan.filter((node) => node.kind === 'join' && node.algorithm === 'nested'),
    [result],
  )

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = result.plan.find((node) => node.id === selectedId) ?? null

  return (
    <div className={styles.player}>
      <div className={styles.planRow} data-details={selected ? true : undefined}>
        <PlanTree
          plan={result.plan}
          stats={result.nodeStats}
          activeNode={view.step?.node ?? null}
          flowing={flowingEdge(view.step, graph, result.plan)}
          pulse={playback.position}
          selected={selected?.id ?? null}
          onSelect={(id) => setSelectedId((current) => (current === id ? null : id))}
        />
        {selected && (
          <NodeDetails
            node={selected}
            stats={result.nodeStats[selected.id]}
            steps={result.steps}
            position={playback.position}
            sources={result.sources}
            onClose={() => setSelectedId(null)}
          />
        )}
      </div>

      <div className={styles.summary}>
        <CostCounters cost={view.cost} />
        <p className={styles.timing}>
          {formatCount(result.totalSteps)} steps in {formatCount(Math.round(result.durationMs))} ms
        </p>
      </div>
      {result.baseline && <BeforeAfter before={result.baseline} after={result.cost} />}

      {result.truncated && (
        <p className={styles.banner} role="note">
          This run took {formatCount(result.totalSteps)} steps. The first{' '}
          {formatCount(result.steps.length)} play one by one; the last position on the timeline
          skips to the final result and counts.
        </p>
      )}

      <PlaybackBar playback={playback} total={total} />
      <JoinView view={joinView} sources={result.sources} stayedNested={stayedNested} />
      <Stage result={result} view={view} playing={playback.playing} />
    </div>
  )
}
