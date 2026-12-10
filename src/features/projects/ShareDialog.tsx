import { useState } from 'react'
import { Button } from '../../components/Button'
import { Dialog } from '../../components/Dialog'
import styles from './ShareDialog.module.css'

type ShareDialogProps = {
  url: string
  onClose: () => void
}

/** The new share link, ready to copy. */
export function ShareDialog({ url, onClose }: ShareDialogProps) {
  const [copied, setCopied] = useState<boolean | null>(null)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <Dialog title="Share link" onClose={onClose}>
      <p className={styles.text}>
        Anyone with this link sees a read-only copy of the project as it is now: the schema, the
        data settings and seed, the indexes and the queries. They can fork it into their own
        workspace. Later changes are not shared; share again to send them.
      </p>
      <div className={styles.row}>
        <input
          className={styles.url}
          aria-label="Share link"
          value={url}
          readOnly
          onFocus={(event) => event.target.select()}
        />
        <Button onClick={() => void copy()}>{copied ? 'Copied' : 'Copy link'}</Button>
      </div>
      {copied === false && (
        <p className={styles.text} role="alert">
          Copying was blocked by the browser. Select the link and copy it by hand.
        </p>
      )}
      <a className={styles.open} href={url} target="_blank" rel="noopener noreferrer">
        Open the link in a new tab
      </a>
    </Dialog>
  )
}
