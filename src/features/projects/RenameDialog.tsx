import { useId, useState } from 'react'
import { Button } from '../../components/Button'
import { Dialog } from '../../components/Dialog'
import { readName, SNAPSHOT_LIMITS } from '../../lib/projectSnapshot'
import styles from './RenameDialog.module.css'

type RenameDialogProps = {
  name: string
  onRename: (name: string) => void
  onClose: () => void
}

export function RenameDialog({ name, onRename, onClose }: RenameDialogProps) {
  const [value, setValue] = useState(name)
  const countId = useId()
  const nearLimit = value.length >= SNAPSHOT_LIMITS.name * 0.9
  return (
    <Dialog title="Rename project" onClose={onClose}>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault()
          onRename(readName(value))
          onClose()
        }}
      >
        <div className={styles.field}>
          <label className={styles.label}>
            Name
            <input
              className={styles.input}
              value={value}
              maxLength={SNAPSHOT_LIMITS.name}
              aria-describedby={countId}
              onChange={(event) => setValue(event.target.value)}
            />
          </label>
          <span id={countId} className={styles.count} data-near-limit={nearLimit || undefined}>
            {value.length} / {SNAPSHOT_LIMITS.name} characters
          </span>
        </div>
        <div className={styles.actions}>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Rename</Button>
        </div>
      </form>
    </Dialog>
  )
}
