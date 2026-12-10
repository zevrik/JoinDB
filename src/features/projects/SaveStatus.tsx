import { useEffect } from 'react'
import { saveProject } from './projectActions'
import styles from './ProjectMenu.module.css'
import { projectStore, useProjectStore } from './projectStore'

/** How long a message such as "Opened Shop" stays before the save state shows again. */
const NOTICE_MS = 3000

const TASK_TEXT = { saving: 'Saving…', sharing: 'Creating link…', opening: 'Opening…' } as const

/** Whether the project is saved, with a Save button when it is not. */
export function SaveStatus({ uid }: { uid: string }) {
  const task = useProjectStore((s) => s.task)
  const notice = useProjectStore((s) => s.notice)
  const dirty = useProjectStore((s) => s.dirty)
  const saved = useProjectStore((s) => s.projectId !== null)

  useEffect(() => {
    if (notice?.tone !== 'success') return
    const timer = window.setTimeout(() => projectStore.setState({ notice: null }), NOTICE_MS)
    return () => window.clearTimeout(timer)
  }, [notice])

  const [tone, text] = task
    ? (['busy', TASK_TEXT[task]] as const)
    : notice
      ? ([notice.tone, notice.text] as const)
      : dirty
        ? (['dirty', 'Unsaved changes'] as const)
        : saved
          ? (['saved', 'Saved'] as const)
          : ([null, ''] as const)

  return (
    <div className={styles.status}>
      <p className={styles.statusText} role="status" data-tone={tone ?? undefined} title={text}>
        {text}
      </p>
      {dirty && !task && (
        <button type="button" className={styles.saveButton} onClick={() => void saveProject(uid)}>
          Save
        </button>
      )}
    </div>
  )
}
