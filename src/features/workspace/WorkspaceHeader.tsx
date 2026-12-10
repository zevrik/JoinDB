import { Link } from 'react-router'
import { BrandMark, BrandWordmark } from '../../components/BrandLogo'
import { SHARING_ENABLED } from '../../lib/featureFlags'
import { ROUTES } from '../../lib/routes'
import { useAuth } from '../auth/useAuth'
import { ProjectMenu, ShareButton } from '../projects'
import { AccountMenu } from './AccountMenu'
import { useSignOutToHome } from './useSignOutToHome'
import styles from './WorkspaceHeader.module.css'
import type { TabId } from './tabs'
import { WorkspaceTabs } from './WorkspaceTabs'

type WorkspaceHeaderProps = {
  tab: TabId
  onTabChange: (tab: TabId) => void
  panelId: string
  onShowShortcuts: () => void
}

/** Brand and project on the left, the sections in the middle, sharing and the account on the right. */
export function WorkspaceHeader({
  tab,
  onTabChange,
  panelId,
  onShowShortcuts,
}: WorkspaceHeaderProps) {
  const { state } = useAuth()
  const signOut = useSignOutToHome()
  const user = state.status === 'signed-in' ? state.user : null

  return (
    <header className={styles.header}>
      <div className={styles.start}>
        <Link className={styles.brand} to={ROUTES.projects} aria-label="JoinDB: your projects">
          <BrandMark className={styles.logo} />
          <BrandWordmark className={styles.wordmark} />
        </Link>
        {user && (
          <>
            <span className={styles.divider} aria-hidden="true">
              /
            </span>
            <ProjectMenu uid={user.uid} />
          </>
        )}
      </div>
      <div className={styles.center}>
        <WorkspaceTabs active={tab} onChange={onTabChange} panelId={panelId} />
      </div>
      <div className={styles.end}>
        {user && (
          <>
            {SHARING_ENABLED && <ShareButton uid={user.uid} />}
            <AccountMenu
              user={user}
              onShowShortcuts={onShowShortcuts}
              onSignOut={() => void signOut()}
            />
          </>
        )}
      </div>
    </header>
  )
}
