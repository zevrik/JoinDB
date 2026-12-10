import { Dialog } from '../../components/Dialog'
import { shortcutLabel } from '../../lib/shortcuts'
import styles from './ShortcutsDialog.module.css'
import { TABS } from './tabs'

type Shortcut = { keys: readonly string[]; action: string }
type ShortcutGroup = { title: string; shortcuts: readonly Shortcut[] }

const SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  {
    title: 'Anywhere',
    shortcuts: [
      {
        keys: [shortcutLabel('alt', `1–${TABS.length}`)],
        action: 'Open a tab, in the order shown',
      },
      { keys: ['Alt'], action: 'Tap to show each tab’s number, then press it' },
      { keys: [shortcutLabel('mod', 'S')], action: 'Save the project' },
      { keys: ['?'], action: 'Show these shortcuts' },
      { keys: ['Esc'], action: 'Close a dialog or menu' },
    ],
  },
  {
    title: 'Tabs',
    shortcuts: [
      { keys: ['←', '→'], action: 'Move to the previous or next tab' },
      { keys: ['Home', 'End'], action: 'Move to the first or last tab' },
    ],
  },
  {
    title: 'SQL editors',
    shortcuts: [
      {
        keys: [shortcutLabel('mod', 'Enter')],
        action: 'Run: Queries, Compare, Optimize and each Transactions session',
      },
    ],
  },
  {
    title: 'Queries playback',
    shortcuts: [
      { keys: ['Space'], action: 'Play or pause' },
      { keys: ['←', '→'], action: 'Step back or forward' },
    ],
  },
  {
    title: 'Normalize',
    shortcuts: [{ keys: ['←', '→'], action: 'Undo the last split, or make the next one' }],
  },
  {
    title: 'Schema',
    shortcuts: [
      { keys: ['←', '→'], action: 'Resize the SQL panel, with the divider focused' },
      { keys: ['Home', 'End'], action: 'Make the SQL panel its narrowest or widest' },
    ],
  },
]

type ShortcutsDialogProps = {
  onClose: () => void
}

/** Every keyboard shortcut in the workspace, opened with ? or from the account menu. */
export function ShortcutsDialog({ onClose }: ShortcutsDialogProps) {
  return (
    <Dialog title="Keyboard shortcuts" onClose={onClose}>
      <div className={styles.groups}>
        {SHORTCUT_GROUPS.map((group) => (
          <section key={group.title} className={styles.group} aria-label={group.title}>
            <h3 className={styles.title}>{group.title}</h3>
            <dl className={styles.list}>
              {group.shortcuts.map((shortcut) => (
                <div key={shortcut.action} className={styles.row}>
                  <dt className={styles.keys}>
                    {shortcut.keys.map((key) => (
                      <kbd key={key} className={styles.key}>
                        {key}
                      </kbd>
                    ))}
                  </dt>
                  <dd className={styles.action}>{shortcut.action}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <p className={styles.note}>
        Plain keys (Space, arrows, ?) do nothing while you are typing in an editor or a field.
      </p>
    </Dialog>
  )
}
