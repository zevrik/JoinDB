// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { describe, expect, it } from 'vitest'
import { ROUTES } from '../../lib/routes'
import { makeAuthValue, signedIn } from '../../test/authTestUtils'
import { AuthContext, type AuthState } from './authContext'
import { RequireAuth } from './RequireAuth'

function SignInProbe() {
  const location = useLocation()
  return <p>sign-in page, from {JSON.stringify(location.state)}</p>
}

function renderAt(path: string, state: AuthState) {
  return render(
    <AuthContext value={makeAuthValue({ state })}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={ROUTES.signIn} element={<SignInProbe />} />
          <Route path={ROUTES.home} element={<p>home page</p>} />
          <Route
            path="*"
            element={
              <RequireAuth>
                <p>private content</p>
              </RequireAuth>
            }
          />
        </Routes>
      </MemoryRouter>
    </AuthContext>,
  )
}

describe('RequireAuth', () => {
  it('shows a status message while the session is loading', () => {
    renderAt('/projects', { status: 'loading' })
    expect(screen.getByRole('status').textContent).toMatch(/checking your session/i)
    expect(screen.queryByText('private content')).toBeNull()
  })

  it('sends signed-out users to sign-in and remembers where they were going', () => {
    renderAt('/s/abc', { status: 'signed-out' })
    expect(screen.getByText('sign-in page, from {"from":"/s/abc"}')).toBeTruthy()
    expect(screen.queryByText('private content')).toBeNull()
  })

  it('keeps the open workspace tab in the remembered address', () => {
    renderAt('/s/abc?tab=compare', { status: 'signed-out' })
    expect(screen.getByText('sign-in page, from {"from":"/s/abc?tab=compare"}')).toBeTruthy()
  })

  it('sends someone who just signed out to the home page, not to sign-in', () => {
    renderAt('/projects', { status: 'signed-out', byUser: true })
    expect(screen.getByText('home page')).toBeTruthy()
  })

  it('renders the page for signed-in users', () => {
    renderAt('/projects', signedIn())
    expect(screen.getByText('private content')).toBeTruthy()
  })
})
