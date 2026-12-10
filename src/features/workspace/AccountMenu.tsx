import { Menu } from '../../components/Menu'
import { toggleTheme, useTheme } from '../../lib/theme'
import type { AppUser } from '../auth/authContext'
import styles from './AccountMenu.module.css'

type AccountMenuProps = {
  user: AppUser
  /** Adds "Keyboard shortcuts" to the menu, where the page has them. */
  onShowShortcuts?: () => void
  onSignOut: () => void
}

/** The signed-in user's avatar; it opens their name, email, the theme, shortcuts and Sign out. */
export function AccountMenu({ user, onShowShortcuts, onSignOut }: AccountMenuProps) {
  const theme = useTheme()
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
        {
          id: 'theme',
          label: theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
          onSelect: toggleTheme,
        },
        ...(onShowShortcuts
          ? [
              {
                id: 'shortcuts',
                label: 'Keyboard shortcuts',
                shortcut: '?',
                onSelect: onShowShortcuts,
              },
            ]
          : []),
        { id: 'separator', separator: true as const },
        { id: 'sign-out', label: 'Sign out', onSelect: onSignOut },
      ]}
    />
  )
}
