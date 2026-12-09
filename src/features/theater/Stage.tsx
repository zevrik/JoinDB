import type { QueryJobResult } from '../../workers/queryProtocol'
import { describeStep } from './describeStep'
import { formatCount } from './format'
import { ResultTable } from './ResultTable'
import { SourceTable } from './SourceTable'
import styles from './Stage.module.css'
import type { StageView } from './stageView'

type StageProps = {
  result: QueryJobResult
  view: StageView
  playing: boolean
}

const LEGEND = [
  { tone: 'scanned', label: 'Scanned' },
  { tone: 'matched', label: 'Matched' },
  { tone: 'discarded', label: 'Discarded' },
] as const

/** The FROM tables side by side, the current step in words, and the result filling up. */
export function Stage({ result, view, playing }: StageProps) {
  const caption = view.fastForwarded
    ? `Skipped ahead over ${formatCount(result.totalSteps - result.steps.length)} unrecorded steps to the final result`
    : view.step
      ? describeStep(view.step, result.sources)
      : view.finished
        ? 'Done'
        : 'Press play or step forward to start'

  return (
    <div className={styles.stage}>
      <div className={styles.captionRow}>
        <p className={styles.caption} aria-live={playing ? 'off' : 'polite'}>
          {caption}
        </p>
        <ul className={styles.legend} aria-label="Colours">
          {LEGEND.map((item) => (
            <li key={item.tone} data-tone={item.tone}>
              {item.label}
            </li>
          ))}
        </ul>
      </div>

      {result.sources.length > 0 && (
        <div className={styles.sources}>
          {result.sources.map((snapshot, index) => (
            <SourceTable
              key={`${snapshot.alias}-${index}`}
              snapshot={snapshot}
              cursor={view.cursors[index] ?? null}
              tones={view.tones[index] ?? new Map()}
              current={view.current[index] ?? new Set()}
            />
          ))}
        </div>
      )}

      <ResultTable
        columns={result.columns}
        rows={result.rows}
        rowCount={result.rowCount}
        emitted={view.emitted}
        follow={!view.finished}
      />
    </div>
  )
}
