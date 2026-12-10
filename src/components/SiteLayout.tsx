import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { BrandMark, BrandWordmark } from './BrandLogo'
import { SiteFooter } from './SiteFooter'
import styles from './SiteLayout.module.css'
import { ThemeToggle } from './ThemeToggle'

type SiteLayoutProps = {
  /** Where the logo goes: the home page for visitors, the dashboard for signed-in users. */
  brandTo: string
  brandLabel: string
  /** Shown at the right of the header, after the theme switch (Sign in, or the account menu). */
  actions?: ReactNode
  signedIn: boolean
  /** Centres the content in the space between header and footer, as on the sign-in page. */
  centered?: boolean
  children: ReactNode
}

/**
 * The frame of the site's own pages (home, sign-in, dashboard): the brand backdrop, a header that
 * stays on top and blurs what scrolls under it, and the footer.
 */
export function SiteLayout({
  brandTo,
  brandLabel,
  actions,
  signedIn,
  centered = false,
  children,
}: SiteLayoutProps) {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.bar}>
          <Link className={styles.brand} to={brandTo} aria-label={brandLabel}>
            <BrandMark className={styles.logo} />
            <BrandWordmark className={styles.wordmark} />
          </Link>
          <div className={styles.actions}>
            <ThemeToggle />
            {actions}
          </div>
        </div>
      </header>
      <main className={styles.main} data-centered={centered || undefined}>
        {children}
      </main>
      <SiteFooter signedIn={signedIn} />
    </div>
  )
}
