import styles from './FullPageStatus.module.css'

export function FullPageStatus({ message }: { message: string }) {
  return (
    <div className={styles.wrapper} role="status" aria-live="polite">
      <span className={styles.spinner} aria-hidden="true" />
      <span>{message}</span>
    </div>
  )
}
