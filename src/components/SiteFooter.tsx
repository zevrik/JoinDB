import { Link } from 'react-router'
import { ROUTES } from '../lib/routes'
import { BrandMark, BrandWordmark } from './BrandLogo'
import styles from './SiteFooter.module.css'

const GITHUB_URL = 'https://github.com/zevrik/JoinDB'

// Read once per page load; render stays pure.
const YEAR = new Date().getFullYear()

type FooterLink = { label: string; to: string | { pathname: string; hash: string } }

/** Visitors get the home page's sections; signed-in users never see the home page. */
const VISITOR_LINKS: readonly FooterLink[] = [
  { label: 'Live demo', to: { pathname: ROUTES.home, hash: 'demo' } },
  { label: 'Features', to: { pathname: ROUTES.home, hash: 'features' } },
  { label: 'Sign in', to: ROUTES.signIn },
]

const MEMBER_LINKS: readonly FooterLink[] = [
  { label: 'Your projects', to: ROUTES.projects },
  { label: 'New project', to: ROUTES.newProject },
]

const OPEN_SOURCE_LINKS = [
  { label: 'Source code', href: GITHUB_URL },
  { label: 'Report an issue', href: `${GITHUB_URL}/issues/new/choose` },
  { label: 'Contributing', href: `${GITHUB_URL}/blob/main/CONTRIBUTING.md` },
  { label: 'Security policy', href: `${GITHUB_URL}/blob/main/SECURITY.md` },
  { label: 'MIT License', href: `${GITHUB_URL}/blob/main/LICENSE` },
] as const

/** The footer of the site's pages (home, sign-in, dashboard); the workspace has none. */
export function SiteFooter({ signedIn }: { signedIn: boolean }) {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.about}>
          <Link className={styles.brand} to={ROUTES.home} aria-label="JoinDB home">
            <BrandMark className={styles.logo} />
            <BrandWordmark className={styles.wordmark} />
          </Link>
          <p className={styles.text}>
            An interactive DBMS simulator. Build tables, generate rows from a seed, and watch every
            query, index, lock and normal form at work, step by step.
          </p>
          <a className={styles.github} href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
            </svg>
            View on GitHub
          </a>
        </div>

        <nav className={styles.column} aria-label="Product">
          <p className={styles.heading}>Product</p>
          <ul className={styles.list}>
            {(signedIn ? MEMBER_LINKS : VISITOR_LINKS).map((link) => (
              <li key={link.label}>
                <Link className={styles.link} to={link.to}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav className={styles.column} aria-label="Open source">
          <p className={styles.heading}>Open source</p>
          <ul className={styles.list}>
            {OPEN_SOURCE_LINKS.map((link) => (
              <li key={link.label}>
                <a
                  className={styles.link}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <div className={styles.bottom}>
        <p>© {YEAR} JoinDB</p>
        <p>Every step comes from a real run of the engine. Nothing is pre-recorded.</p>
      </div>
    </footer>
  )
}
