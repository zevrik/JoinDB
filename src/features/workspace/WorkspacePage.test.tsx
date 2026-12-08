// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { makeAuthValue, signedIn } from '../../test/authTestUtils'
import { AuthContext } from '../auth/authContext'
import { WorkspacePage } from './WorkspacePage'

// React Flow and CodeMirror need real layout APIs that jsdom lacks; the studio is tested on its own.
vi.mock('../schema', () => ({ SchemaStudio: () => <p>schema studio</p> }))

describe('WorkspacePage', () => {
  it('shows the signed-in user and loads the schema studio', async () => {
    render(
      <AuthContext value={makeAuthValue({ state: signedIn() })}>
        <WorkspacePage />
      </AuthContext>,
    )
    expect(screen.getByText('Ada Lovelace')).toBeTruthy()
    expect(await screen.findByText('schema studio')).toBeTruthy()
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
