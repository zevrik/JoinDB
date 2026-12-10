import { Button } from '../../components/Button'
import type { JoinBack } from '../../engine/normalize/dataChecks'
import { formatFd } from '../../engine/normalize/fds'
import type { DecompositionStep, Fd, TargetForm } from '../../engine/normalize/types'
import styles from './SplitControls.module.css'

const TARGETS: readonly TargetForm[] = ['2NF', '3NF', 'BCNF']

type SplitControlsProps = {
  target: TargetForm
  onTargetChange: (target: TargetForm) => void
  steps: readonly DecompositionStep[]
  step: number
  onStepChange: (step: number) => void
  lost: readonly Fd[]
  /** Whether the tables shown join back to the original rows; null until the data is checked. */
  joinBack: JoinBack | null
}

/** Pick a target form and split one step at a time, with what each split did and what it cost. */
export function SplitControls(props: SplitControlsProps) {
  const { target, onTargetChange, steps, step, onStepChange, lost, joinBack } = props
  const current = steps[step - 1]
  const done = step >= steps.length

  return (
    <section className={styles.controls} aria-label="Decomposition">
      <div className={styles.row}>
        <div className={styles.targets} role="group" aria-label="Target normal form">
          {TARGETS.map((form) => (
            <button
              key={form}
              type="button"
              className={styles.target}
              aria-pressed={form === target}
              onClick={() => onTargetChange(form)}
            >
              {form}
            </button>
          ))}
        </div>
        <div className={styles.buttons}>
          <Button
            variant="secondary"
            onClick={() => onStepChange(step - 1)}
            disabled={step === 0}
            aria-keyshortcuts="ArrowLeft"
            title="Back (←)"
          >
            Back
          </Button>
          <Button
            onClick={() => onStepChange(step + 1)}
            disabled={done}
            aria-keyshortcuts="ArrowRight"
            title="Next split (→)"
          >
            {step === 0 ? 'Split' : 'Next split'}
          </Button>
          <Button variant="ghost" onClick={() => onStepChange(done ? 0 : steps.length)}>
            {done && steps.length > 0 ? 'Start over' : 'Show all'}
          </Button>
        </div>
        <span className={styles.progress} aria-live="polite">
          {steps.length === 0 ? `Already in ${target}` : `Split ${step} of ${steps.length}`}
        </span>
      </div>

      {current ? (
        <p className={styles.explanation}>{current.explanation}</p>
      ) : (
        <p className={styles.hint}>
          {steps.length === 0
            ? `Nothing to split: this table already meets ${target}.`
            : `${steps.length} split${steps.length === 1 ? '' : 's'} take this table to ${target}. Press Split to watch the first.`}
        </p>
      )}

      {step > 0 && joinBack && (
        <p className={styles.verdict} data-ok={joinBack.lossless}>
          {joinBack.lossless
            ? `Lossless: joining these tables gives back all ${joinBack.originalRows} rows, and no others.`
            : `Lossy on this data: joining these tables invents ${joinBack.extraRows} rows. A dependency you typed does not hold in the rows.`}
        </p>
      )}
      {lost.length > 0 && (
        <p className={styles.lost}>
          No single table can check{' '}
          {lost.map((fd, index) => (
            <span key={formatFd(fd)}>
              {index > 0 && ', '}
              <code>{formatFd(fd)}</code>
            </span>
          ))}{' '}
          any more: BCNF can cost a dependency. 3NF never does.
        </p>
      )}
    </section>
  )
}
