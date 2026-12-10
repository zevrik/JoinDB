import { AnimatePresence, MotionConfig } from 'motion/react'
import { Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router'
import { FullPageStatus } from './components/FullPageStatus'
import { PageTransition } from './components/PageTransition'
import { AuthProvider } from './features/auth/AuthProvider'
import { RequireAuth } from './features/auth/RequireAuth'
import { SignInPage } from './features/auth/SignInPage'
import { HomePage } from './features/landing'
import { SharePage } from './features/projects'
import { DashboardPage } from './features/workspace/DashboardPage'
import { WorkspacePage } from './features/workspace/WorkspacePage'
import { SHARING_ENABLED } from './lib/featureFlags'
import { pageKey, ROUTES } from './lib/routes'

export function App() {
  return (
    // reducedMotion="user" makes every Motion animation honour the OS reduced-motion setting.
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <AuthProvider>
          <AnimatedRoutes />
        </AuthProvider>
      </BrowserRouter>
    </MotionConfig>
  )
}

function AnimatedRoutes() {
  const location = useLocation()

  // Keying <Routes> by page lets AnimatePresence play the old page's exit before the new enters.
  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={pageKey(location.pathname)}>
        <Route
          path={ROUTES.home}
          element={
            <PageTransition>
              <HomePage />
            </PageTransition>
          }
        />
        <Route
          path={ROUTES.signIn}
          element={
            <PageTransition>
              <SignInPage />
            </PageTransition>
          }
        />
        {/* Share links open without signing in: the copy is read-only. Off for now (featureFlags). */}
        {SHARING_ENABLED && (
          <Route
            path={ROUTES.share}
            element={
              <PageTransition>
                <Suspense fallback={<FullPageStatus message="Opening the shared project…" />}>
                  <SharePage />
                </Suspense>
              </PageTransition>
            }
          />
        )}
        <Route
          path={ROUTES.projects}
          element={
            <RequireAuth>
              <PageTransition>
                <DashboardPage />
              </PageTransition>
            </RequireAuth>
          }
        />
        {/* One route for /projects/new and /projects/:id, so the first save keeps the page. */}
        <Route
          path={ROUTES.project}
          element={
            <RequireAuth>
              <PageTransition>
                <WorkspacePage />
              </PageTransition>
            </RequireAuth>
          }
        />
        <Route path="*" element={<Navigate to={ROUTES.home} replace />} />
      </Routes>
    </AnimatePresence>
  )
}
