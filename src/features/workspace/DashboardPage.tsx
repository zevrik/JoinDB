import { SiteLayout } from '../../components/SiteLayout'
import { ROUTES } from '../../lib/routes'
import { useAuth } from '../auth/useAuth'
import { ProjectList } from '../projects'
import { AccountMenu } from './AccountMenu'
import styles from './DashboardPage.module.css'
import { useSignOutToHome } from './useSignOutToHome'

/** Where a signed-in user lands: every saved project, and a way to start a new one. */
export function DashboardPage() {
  const { state } = useAuth()
  const signOut = useSignOutToHome()
  const user = state.status === 'signed-in' ? state.user : null

  return (
    <SiteLayout
      brandTo={ROUTES.projects}
      brandLabel="JoinDB: your projects"
      signedIn
      actions={user && <AccountMenu user={user} onSignOut={() => void signOut()} />}
    >
      <div className={styles.content}>{user && <ProjectList uid={user.uid} />}</div>
    </SiteLayout>
  )
}
