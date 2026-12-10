import { useEffect, useState } from 'react'
import { Button } from '../../components/Button'
import { SNAPSHOT_LIMITS } from '../../lib/projectSnapshot'
import { saveProject, shareProject } from './projectActions'
import styles from './ProjectMenu.module.css'
import { ProjectsDialog } from './ProjectsDialog'
import { projectStore, useProjectStore } from './projectStore'
import { ShareDialog } from './ShareDialog'

type ProjectMenuProps = {
  /** The signed-in user: projects are saved under their account. */
  uid: string
}

/** How long "Saved" stays next to the buttons. */
const NOTICE_MS = 2500

/** Name, save, share and open projects, in the workspace header. */
export function ProjectMenu({ uid }: ProjectMenuProps) {
  const name = useProjectStore((s) => s.name)
  const task = useProjectStore((s) => s.task)
  const notice = useProjectStore((s) => s.notice)
  const shareUrl = useProjectStore((s) => s.shareUrl)
  const [projectsOpen, setProjectsOpen] = useState(false)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void saveProject(uid)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [uid])

  useEffect(() => {
    if (notice?.tone !== 'success') return
    const timer = window.setTimeout(() => projectStore.setState({ notice: null }), NOTICE_MS)
    return () => window.clearTimeout(timer)
  }, [notice])

  return (
    <div className={styles.menu}>
      <input
        className={styles.name}
        aria-label="Project name"
        value={name}
        maxLength={SNAPSHOT_LIMITS.name}
        onChange={(event) => projectStore.getState().setName(event.target.value)}
      />
      <Button
        variant="ghost"
        disabled={task !== null}
        title="Save (Ctrl + S)"
        onClick={() => void saveProject(uid)}
      >
        {task === 'saving' ? 'Saving…' : 'Save'}
      </Button>
      <Button variant="ghost" disabled={task !== null} onClick={() => void shareProject(uid)}>
        {task === 'sharing' ? 'Sharing…' : 'Share'}
      </Button>
      <Button variant="ghost" disabled={task !== null} onClick={() => setProjectsOpen(true)}>
        {task === 'opening' ? 'Opening…' : 'Projects'}
      </Button>
      <p className={styles.notice} role="status" data-tone={notice?.tone}>
        {notice?.text}
      </p>
      {shareUrl && (
        <ShareDialog url={shareUrl} onClose={() => projectStore.setState({ shareUrl: null })} />
      )}
      {projectsOpen && <ProjectsDialog uid={uid} onClose={() => setProjectsOpen(false)} />}
    </div>
  )
}
