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
        Anyone with this link sees a read-only copy of the project as saved now: the schema, the
        data settings and seed, the indexes and the queries. They can save a copy to their own
        projects, but nobody can change yours. This project keeps this one link: after more changes,
        share again to update what it shows.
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
