import { useEffect, useId, useState } from 'react'
import { Button } from '../../components/Button'
import type { TxDemo } from '../../engine/tx/demos'
import { ISOLATION_LABELS, ISOLATION_LEVELS, type IsolationLevel } from '../../engine/tx/types'
import styles from './DemoBar.module.css'

/** Time between steps when the demo plays by itself: long enough to read each note. */
const STEP_MS = 1400

type DemoBarProps = {
  demo: TxDemo
  level: IsolationLevel
  step: number
  onLevelChange: (level: IsolationLevel) => void
  onStepChange: (step: number) => void
}

/** A demo's script: pick a level, read what it predicts, then step through and watch. */
export function DemoBar({ demo, level, step, onLevelChange, onStepChange }: DemoBarProps) {
  const levelId = useId()
  const [playing, setPlaying] = useState(false)
  const total = demo.steps.length
  const finished = step >= total

  // Playing stops by itself at the last step.
  const active = playing && !finished

  useEffect(() => {
    if (!active) return
    const timer = setTimeout(() => onStepChange(step + 1), STEP_MS)
    return () => clearTimeout(timer)
  }, [active, step, onStepChange])

  const goTo = (next: number) => {
    setPlaying(false)
    onStepChange(next)
  }
  const play = () => {
    if (finished) onStepChange(0)
    setPlaying(true)
  }

  return (
    <section className={styles.bar} aria-label={`${demo.title} demo`}>
      <div className={styles.top}>
        <div>
          <h2 className={styles.title}>{demo.title}</h2>
          <p className={styles.summary}>{demo.summary}</p>
        </div>
        <label className={styles.level} htmlFor={levelId}>
          <span className={styles.levelLabel}>Isolation, both sessions</span>
          <select
            id={levelId}
            value={level}
            onChange={(event) => {
              setPlaying(false)
              onLevelChange(event.target.value as IsolationLevel)
            }}
          >
            {ISOLATION_LEVELS.map((option) => (
              <option key={option} value={option}>
                {ISOLATION_LABELS[option]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <p className={styles.prediction}>
        <strong>{ISOLATION_LABELS[level]} predicts:</strong> {demo.predictions[level]}
      </p>

      <ol className={styles.steps}>
        {demo.steps.map((item, index) => (
          <li
            key={index}
            className={styles.step}
            data-session={item.session}
            data-state={index < step ? 'played' : index === step ? 'next' : 'later'}
            aria-current={index === step ? 'step' : undefined}
          >
            <span className={styles.who}>{item.session}</span>
            <span className={styles.body}>
              <code className={styles.sql}>{item.sql}</code>
              <span className={styles.note}>{item.note}</span>
            </span>
          </li>
        ))}
      </ol>

      <div className={styles.actions}>
        <Button
          variant="secondary"
          onClick={() => goTo(Math.max(0, step - 1))}
          disabled={step === 0 || active}
        >
          Back
        </Button>
        <Button onClick={() => goTo(step + 1)} disabled={finished || active}>
          {step === 0 ? 'Play step 1' : `Play step ${step + 1}`}
        </Button>
        {active ? (
          <Button variant="ghost" onClick={() => setPlaying(false)}>
            Pause
          </Button>
        ) : (
          <Button variant="ghost" onClick={play}>
            {finished ? 'Replay all' : 'Play all'}
          </Button>
        )}
        <span className={styles.progress} aria-live="polite">
          {step} of {total} steps played
        </span>
      </div>
    </section>
  )
}
