import { Button } from '../../components/Button'
import { useAuth } from '../auth/useAuth'
import styles from './WorkspacePage.module.css'

export function WorkspacePage() {
  const { state, signOut } = useAuth()
  const user = state.status === 'signed-in' ? state.user : null
  const name = user?.displayName ?? user?.email ?? 'Signed in'

  return (
    <div className={styles.layout}>
      <header className={styles.header}>
        <span className={styles.brand}>JoinDB</span>
        <div className={styles.account}>
          {user?.photoURL && (
            <img
              className={styles.avatar}
              src={user.photoURL}
              alt=""
              width={28}
              height={28}
              referrerPolicy="no-referrer"
            />
          )}
          <span className={styles.name}>{name}</span>
          <Button variant="ghost" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </header>

      <main className={styles.main}>
        <section className={styles.empty} aria-labelledby="workspace-empty-title">
          <h1 id="workspace-empty-title" className={styles.emptyTitle}>
            Your workspace is empty
          </h1>
          <p className={styles.emptyText}>
            Tables you build or paste as SQL will appear here as cards on a canvas.
          </p>
        </section>
      </main>
    </div>
  )
}
