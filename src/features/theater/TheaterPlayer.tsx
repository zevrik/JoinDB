import { useEffect, useMemo, useState } from 'react'
import type { QueryJobResult } from '../../workers/queryProtocol'
import { CostCounters } from './CostCounters'
import { formatCount } from './format'
import { buildFrames } from './frames'
import { PlanStrip } from './PlanStrip'
import { PlaybackBar } from './PlaybackBar'
import { Stage } from './Stage'
import { stageAt, timelineLength } from './stageView'
import styles from './TheaterPlayer.module.css'
import { theaterStore } from './theaterStore'
import { useKeyboardControls } from './useKeyboardControls'
import { usePlayback } from './usePlayback'

type TheaterPlayerProps = {
  result: QueryJobResult
  /** A new id for every run restarts the playback. */
  runId: number
}

/** Plays one run's recorded steps: plan, counters, tables and the timeline. */
export function TheaterPlayer({ result, runId }: TheaterPlayerProps) {
  const total = timelineLength(result)
  const frames = useMemo(
    () =>
      buildFrames(
        result.steps,
        result.sources.map((source) => source.alias),
      ),
    [result],
  )
  // A run plays once when it arrives; switching tabs and back shows where it ended.
  const [autoplay] = useState(() => theaterStore.getState().playedRunId !== runId)
  useEffect(() => theaterStore.getState().markPlayed(runId), [runId])
  const playback = usePlayback(total, runId, autoplay)
  useKeyboardControls(playback)
  const view = stageAt(result, frames, playback.position)

  return (
    <div className={styles.player}>
      <PlanStrip plan={result.plan} activeNode={view.step?.node ?? null} />
      <div className={styles.summary}>
        <CostCounters cost={view.cost} />
        <p className={styles.timing}>
          {formatCount(result.totalSteps)} steps in {formatCount(Math.round(result.durationMs))} ms
        </p>
      </div>

      {result.truncated && (
        <p className={styles.banner} role="note">
          This run took {formatCount(result.totalSteps)} steps. The first{' '}
          {formatCount(result.steps.length)} play one by one; the last position on the timeline
          skips to the final result and counts.
        </p>
      )}

      <PlaybackBar playback={playback} total={total} />
      <Stage result={result} view={view} playing={playback.playing} />
    </div>
  )
}
