import { Button } from '../../components/Button'
import { TX_DEMOS } from '../../engine/tx/demos'
import styles from './ModeBar.module.css'
import type { TxMode } from './txStore'

const MODES: { id: TxMode; label: string }[] = [
  { id: 'free', label: 'Free play' },
  ...TX_DEMOS.map((demo) => ({ id: demo.id, label: demo.title })),
]

type ModeBarProps = {
  mode: TxMode
  onModeChange: (mode: TxMode) => void
  onReset: () => void
  canReset: boolean
}

/** Free play on the project's tables, or one of the demos; and a way to start over. */
export function ModeBar({ mode, onModeChange, onReset, canReset }: ModeBarProps) {
  return (
    <div className={styles.bar}>
      <div className={styles.modes} role="group" aria-label="Playground mode">
        {MODES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={styles.mode}
            aria-pressed={item.id === mode}
            onClick={() => onModeChange(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <p className={styles.legend}>
        Padlocks: <strong>S</strong> read, <strong>X</strong> write, <strong>IX</strong> intent to
        write
      </p>
      <Button variant="secondary" onClick={onReset} disabled={!canReset}>
        Start over
      </Button>
    </div>
  )
}
