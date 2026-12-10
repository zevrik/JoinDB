import { lazy, Suspense } from 'react'
import { Navigate } from 'react-router'
import { FullPageStatus } from '../../components/FullPageStatus'
import { ROUTES } from '../../lib/routes'
import { useAuth } from '../auth/useAuth'

// Signed-in users never see the home page, so its code (the demo included) loads only for visitors.
const LandingPage = lazy(() =>
  import('./LandingPage').then((module) => ({ default: module.LandingPage })),
)

/** The site's front door: visitors get the home page, signed-in users go to their projects. */
export function HomePage() {
  const { state } = useAuth()
  if (state.status === 'loading') return <FullPageStatus message="Checking your session…" />
  if (state.status === 'signed-in') return <Navigate to={ROUTES.projects} replace />
  return (
    <Suspense fallback={<FullPageStatus message="Loading JoinDB…" />}>
      <LandingPage />
    </Suspense>
  )
}
