import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { FullPageStatus } from '../../components/FullPageStatus'
import { ROUTES } from '../../lib/routes'
import { useAuth } from './useAuth'

/**
 * Renders its children only for signed-in users. Everyone else goes to the sign-in page, except
 * someone who just pressed Sign out: they go to the home page.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { state } = useAuth()
  const location = useLocation()

  if (state.status === 'loading') return <FullPageStatus message="Checking your session…" />
  if (state.status === 'signed-out') {
    if (state.byUser) return <Navigate to={ROUTES.home} replace />
    return (
      <Navigate to={ROUTES.signIn} replace state={{ from: location.pathname + location.search }} />
    )
  }
  return children
}
