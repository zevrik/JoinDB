import { useEffect, useState } from 'react'
import { Menu, type MenuItem } from '../../components/Menu'
import { shortcutLabel } from '../../lib/shortcuts'
import { confirmReplace, saveProject, startNewProject, watchUnsavedChanges } from './projectActions'
import styles from './ProjectMenu.module.css'
import { ProjectsDialog } from './ProjectsDialog'
import { ProjectName } from './ProjectName'
import { projectStore, useProjectStore } from './projectStore'
import { SaveStatus } from './SaveStatus'

type ProjectMenuProps = {
  /** The signed-in user: projects are saved under their account. */
  uid: string
}

/**
 * The project switcher in the workspace header: a click on the name renames it in place, the
 * arrow beside it opens a menu to save, start or open a project, and the save status sits after
 * them.
 */
export function ProjectMenu({ uid }: ProjectMenuProps) {
  const name = useProjectStore((s) => s.name)
  const task = useProjectStore((s) => s.task)
  const dirty = useProjectStore((s) => s.dirty)
  const [projectsOpen, setProjectsOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)

  useEffect(() => watchUnsavedChanges(), [])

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

  // Closing the tab with unsaved work gets the browser's "Leave site?" question.
  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  const items: MenuItem[] = [
    {
      id: 'save',
      label: 'Save',
      shortcut: shortcutLabel('mod', 'S'),
      disabled: task !== null,
      onSelect: () => void saveProject(uid),
    },
    { id: 'split', separator: true },
    {
      id: 'new',
      label: 'New project',
      disabled: task !== null,
      onSelect: () => {
        void confirmReplace().then(async (ok) => {
          if (ok) await startNewProject()
        })
      },
    },
    {
      id: 'open',
      label: 'Open project…',
      disabled: task !== null,
      onSelect: () => setProjectsOpen(true),
    },
  ]

  return (
    <div className={styles.project}>
      <div className={styles.nameGroup}>
        <ProjectName
          name={name}
          editing={renaming}
          onEditingChange={setRenaming}
          onRename={(next) => projectStore.getState().setName(next)}
        />
        <Menu
          label={`Project: ${name}`}
          triggerClassName={styles.trigger}
          trigger={
            <svg className={styles.chevron} viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4 6l4 4 4-4" />
            </svg>
          }
          items={items}
        />
      </div>
      <SaveStatus uid={uid} />
      {projectsOpen && <ProjectsDialog uid={uid} onClose={() => setProjectsOpen(false)} />}
    </div>
  )
}
