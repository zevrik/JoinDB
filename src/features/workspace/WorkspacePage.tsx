import { lazy, Suspense } from 'react'
import { Button } from '../../components/Button'
import { FullPageStatus } from '../../components/FullPageStatus'
import { useAuth } from '../auth/useAuth'
import styles from './WorkspacePage.module.css'

// The studio pulls in CodeMirror, React Flow and the SQL parser; load it only after sign-in.
const SchemaStudio = lazy(() =>
  import('../schema').then((module) => ({ default: module.SchemaStudio })),
)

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
        <Suspense fallback={<FullPageStatus message="Loading Schema Studio…" />}>
          <SchemaStudio />
        </Suspense>
      </main>
    </div>
  )
}
