import { useState } from 'react'
import { Navigate, useLocation } from 'react-router'
import { BrandMark, BrandWordmark } from '../../components/BrandLogo'
import { Button } from '../../components/Button'
import { FullPageStatus } from '../../components/FullPageStatus'
import { SiteLayout } from '../../components/SiteLayout'
import { ROUTES, safeRedirectPath } from '../../lib/routes'
import type { AuthProviderId } from './authContext'
import { describeAuthError } from './authErrors'
import { ProviderIcon } from './ProviderIcon'
import styles from './SignInPage.module.css'
import { useAuth } from './useAuth'

// The first provider is the primary action; the rest are secondary, so the card has one focal button.
const PROVIDERS: readonly { id: AuthProviderId; label: string }[] = [
  { id: 'google', label: 'Continue with Google' },
  { id: 'github', label: 'Continue with GitHub' },
]

export function SignInPage() {
  const { state, configured, missingConfig, signInWith } = useAuth()
  const location = useLocation()
  const [pending, setPending] = useState<AuthProviderId | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (state.status === 'loading') return <FullPageStatus message="Checking your session…" />
  if (state.status === 'signed-in') {
    return <Navigate to={safeRedirectPath(location.state)} replace />
  }

  async function handleSignIn(provider: AuthProviderId) {
    setError(null)
    setPending(provider)
    try {
      await signInWith(provider)
    } catch (caught) {
      setError(describeAuthError(caught))
    } finally {
      setPending(null)
    }
  }

  return (
    <SiteLayout brandTo={ROUTES.home} brandLabel="JoinDB home" signedIn={false} centered>
      <section className={styles.card} aria-labelledby="sign-in-title">
        <BrandMark className={styles.mark} />
        <h1 id="sign-in-title" className={styles.title}>
          <span className={styles.visuallyHidden}>JoinDB</span>
          <BrandWordmark className={styles.wordmark} />
        </h1>
        <p className={styles.tagline}>Build schemas, generate data, and watch queries run.</p>

        {!configured && (
          <div className={styles.notice} role="alert">
            <p>
              Firebase is not configured. Copy <code>.env.example</code> to <code>.env.local</code>{' '}
              and fill in:
            </p>
            <ul>
              {missingConfig.map((key) => (
                <li key={key}>
                  <code>{key}</code>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className={styles.actions}>
          {PROVIDERS.map(({ id, label }, index) => (
            <Button
              key={id}
              variant={index === 0 ? 'primary' : 'secondary'}
              className={styles.provider}
              onClick={() => void handleSignIn(id)}
              disabled={!configured || pending !== null}
              aria-busy={pending === id}
            >
              <ProviderIcon provider={id} className={styles.providerIcon} />
              {pending === id ? 'Signing in…' : label}
            </Button>
          ))}
        </div>

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </section>
    </SiteLayout>
  )
}
