import type { CSSProperties } from 'react'
import { formatCount } from './format'
import styles from './PlaybackBar.module.css'
import { SPEEDS, type Playback, type Speed } from './usePlayback'

type PlaybackBarProps = { playback: Playback; total: number }

/** Play, pause, step and a scrubber over the recorded steps, like a video timeline. */
export function PlaybackBar({ playback, total }: PlaybackBarProps) {
  const { position, playing } = playback
  const atStart = position <= 0
  const atEnd = position >= total

  return (
    <div className={styles.bar} role="group" aria-label="Playback">
      <div className={styles.buttons}>
        <button
          type="button"
          className={styles.button}
          onClick={() => playback.seek(0)}
          disabled={atStart}
          aria-label="Back to start"
          title="Back to start"
        >
          ⏮
        </button>
        <button
          type="button"
          className={styles.button}
          onClick={playback.stepBack}
          disabled={atStart}
          aria-label="Step back"
          title="Step back (←)"
        >
          ◀
        </button>
        <button
          type="button"
          className={`${styles.button} ${styles.play}`}
          onClick={playback.toggle}
          disabled={total === 0}
          aria-label={playing ? 'Pause' : 'Play'}
          title={playing ? 'Pause (space)' : 'Play (space)'}
        >
          {playing ? '⏸' : '▶'}
        </button>
        <button
          type="button"
          className={styles.button}
          onClick={playback.stepForward}
          disabled={atEnd}
          aria-label="Step forward"
          title="Step forward (→)"
        >
          ▶▏
        </button>
        <button
          type="button"
          className={styles.button}
          onClick={() => playback.seek(total)}
          disabled={atEnd}
          aria-label="Skip to end"
          title="Skip to end"
        >
          ⏭
        </button>
      </div>

      <input
        className={styles.scrubber}
        type="range"
        min={0}
        max={total}
        value={position}
        style={{ '--fill': `${total > 0 ? (position / total) * 100 : 0}%` } as CSSProperties}
        disabled={total === 0}
        aria-label="Step"
        aria-valuetext={`Step ${formatCount(position)} of ${formatCount(total)}`}
        onChange={(event) => playback.seek(Number(event.target.value))}
      />
      <span className={styles.position}>
        {formatCount(position)} / {formatCount(total)}
      </span>

      <label className={styles.speed}>
        <span>Speed</span>
        <select
          value={playback.speed}
          onChange={(event) => playback.setSpeed(Number(event.target.value) as Speed)}
        >
          {SPEEDS.map((speed) => (
            <option key={speed} value={speed}>
              {speed}×
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
