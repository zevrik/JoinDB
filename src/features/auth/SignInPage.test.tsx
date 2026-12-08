// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { ROUTES } from '../../lib/routes'
import { makeAuthValue, signedIn } from '../../test/authTestUtils'
import { AuthContext, type AuthContextValue } from './authContext'
import { SignInPage } from './SignInPage'

function renderSignIn(value: AuthContextValue, from?: string) {
  return render(
    <AuthContext value={value}>
      <MemoryRouter initialEntries={[{ pathname: ROUTES.signIn, state: from ? { from } : null }]}>
        <Routes>
          <Route path={ROUTES.signIn} element={<SignInPage />} />
          <Route path="*" element={<p>landed on another page</p>} />
        </Routes>
      </MemoryRouter>
    </AuthContext>,
  )
}

function button(name: RegExp): HTMLButtonElement {
  return screen.getByRole<HTMLButtonElement>('button', { name })
}

describe('SignInPage', () => {
  it('offers Google and GitHub sign-in', () => {
    renderSignIn(makeAuthValue())
    expect(button(/google/i).disabled).toBe(false)
    expect(button(/github/i).disabled).toBe(false)
  })

  it('signs in with the chosen provider', () => {
    const signInWith = vi.fn(() => Promise.resolve())
    renderSignIn(makeAuthValue({ signInWith }))
    fireEvent.click(button(/github/i))
    expect(signInWith).toHaveBeenCalledWith('github')
  })

  it('shows a helpful message when sign-in fails', async () => {
    const signInWith = vi.fn(() => Promise.reject({ code: 'auth/popup-blocked' }))
    renderSignIn(makeAuthValue({ signInWith }))
    fireEvent.click(button(/google/i))
    expect((await screen.findByRole('alert')).textContent).toMatch(/blocked the sign-in pop-up/)
  })

  it('shows nothing when the user closes the pop-up', async () => {
    const signInWith = vi.fn(() => Promise.reject({ code: 'auth/popup-closed-by-user' }))
    renderSignIn(makeAuthValue({ signInWith }))
    fireEvent.click(button(/google/i))
    await vi.waitFor(() => expect(button(/google/i).disabled).toBe(false))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('explains missing Firebase config and disables the buttons', () => {
    renderSignIn(makeAuthValue({ configured: false, missingConfig: ['VITE_FIREBASE_API_KEY'] }))
    expect(screen.getByRole('alert').textContent).toContain('VITE_FIREBASE_API_KEY')
    expect(button(/google/i).disabled).toBe(true)
    expect(button(/github/i).disabled).toBe(true)
  })

  it('sends signed-in users on to where they were going', () => {
    renderSignIn(makeAuthValue({ state: signedIn() }), '/somewhere')
    expect(screen.getByText('landed on another page')).toBeTruthy()
  })
})
