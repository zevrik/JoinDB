import { useEffect } from 'react'
import { saveProject } from './projectActions'
import { projectStore, useProjectStore } from './projectStore'
import styles from './SaveStatus.module.css'

/** How long a message such as "Opened Shop" stays before it goes away by itself. */
const NOTICE_MS = 3000

const TASK_TEXT = { saving: 'Saving…', sharing: 'Sharing…', opening: 'Opening…' } as const

const dismiss = () => projectStore.setState({ notice: null })

/**
 * Whether the project is saved, as one chip of a fixed size: "Saved", or "Not saved", which saves
 * when clicked. Longer messages float in a bubble under it, so nothing else in the header moves.
 */
export function SaveStatus({ uid }: { uid: string }) {
  const task = useProjectStore((s) => s.task)
  const notice = useProjectStore((s) => s.notice)
  const dirty = useProjectStore((s) => s.dirty)
  const saved = useProjectStore((s) => s.projectId !== null)

  useEffect(() => {
    if (notice?.tone !== 'success') return
    const timer = window.setTimeout(dismiss, NOTICE_MS)
    return () => window.clearTimeout(timer)
  }, [notice])

  return (
    <div className={styles.slot}>
      <div className={styles.live} role="status">
        {task ? (
          <span className={styles.chip} data-tone="busy" title={TASK_TEXT[task]}>
            <span className={styles.label}>{TASK_TEXT[task]}</span>
          </span>
        ) : dirty ? (
          <button
            type="button"
            className={styles.chip}
            data-tone="dirty"
            title="Save now (Ctrl+S)"
            aria-keyshortcuts="Control+S"
            onClick={() => void saveProject(uid)}
          >
            <span className={styles.label}>Not saved</span>
          </button>
        ) : saved ? (
          <span className={styles.chip} data-tone="saved" title="Saved">
            <span className={styles.label}>Saved</span>
          </span>
        ) : null}
      </div>
      <div className={styles.bubbleAnchor} aria-live="polite">
        {notice && (
          <p className={styles.bubble} data-tone={notice.tone}>
            <span className={styles.message}>{notice.text}</span>
            <button
              type="button"
              className={styles.close}
              aria-label="Dismiss message"
              onClick={dismiss}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M4 4l8 8M12 4l-8 8" />
              </svg>
            </button>
          </p>
        )}
      </div>
    </div>
  )
}
