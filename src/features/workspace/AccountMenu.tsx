import { Menu } from '../../components/Menu'
import type { AppUser } from '../auth/authContext'
import styles from './AccountMenu.module.css'

type AccountMenuProps = {
  user: AppUser
  onShowShortcuts: () => void
  onSignOut: () => void
}

/** The signed-in user's avatar; it opens their name, email, the shortcuts and Sign out. */
export function AccountMenu({ user, onShowShortcuts, onSignOut }: AccountMenuProps) {
  const name = user.displayName ?? user.email ?? 'Signed in'
  const initial = name.trim().charAt(0).toUpperCase() || '?'
  return (
    <Menu
      label={`Account: ${name}`}
      align="end"
      triggerClassName={styles.trigger}
      trigger={
        user.photoURL ? (
          <img
            className={styles.avatar}
            src={user.photoURL}
            alt=""
            width={30}
            height={30}
            referrerPolicy="no-referrer"
          />
        ) : (
          <span className={styles.avatar} aria-hidden="true">
            {initial}
          </span>
        )
      }
      header={
        <div className={styles.who}>
          <span className={styles.name}>{name}</span>
          {user.email && user.email !== name && <span className={styles.email}>{user.email}</span>}
        </div>
      }
      items={[
        { id: 'shortcuts', label: 'Keyboard shortcuts', shortcut: '?', onSelect: onShowShortcuts },
        { id: 'separator', separator: true },
        { id: 'sign-out', label: 'Sign out', onSelect: onSignOut },
      ]}
    />
  )
}
