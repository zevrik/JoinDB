// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { makeAuthValue, signedIn } from '../../test/authTestUtils'
import { AuthContext } from '../auth/authContext'
import { WorkspacePage } from './WorkspacePage'

describe('WorkspacePage', () => {
  it('shows the signed-in user and an empty workspace', () => {
    render(
      <AuthContext value={makeAuthValue({ state: signedIn() })}>
        <WorkspacePage />
      </AuthContext>,
    )
    expect(screen.getByText('Ada Lovelace')).toBeTruthy()
    expect(screen.getByRole('heading', { name: /workspace is empty/i })).toBeTruthy()
  })

  it('signs out', () => {
    const signOut = vi.fn(() => Promise.resolve())
    render(
      <AuthContext value={makeAuthValue({ state: signedIn(), signOut })}>
        <WorkspacePage />
      </AuthContext>,
    )
    fireEvent.click(screen.getByRole('button', { name: /sign out/i }))
    expect(signOut).toHaveBeenCalledOnce()
  })
})
