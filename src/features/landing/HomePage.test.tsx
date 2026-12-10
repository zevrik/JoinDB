// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeAll, describe, expect, it } from 'vitest'
import type { AuthState } from '../auth/authContext'
import { AuthContext } from '../auth/authContext'
import { makeAuthValue, signedIn } from '../../test/authTestUtils'
import { installLayoutMocks } from '../../test/layoutMocks'
import { HomePage } from './HomePage'

beforeAll(async () => {
  installLayoutMocks()
  // The page is lazy; loading it once here keeps the first test inside findBy's timeout.
  await import('./LandingPage')
})

function renderHome(state: AuthState) {
  render(
    <AuthContext value={makeAuthValue({ state })}>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/projects" element={<p>your projects</p>} />
        </Routes>
      </MemoryRouter>
    </AuthContext>,
  )
}

describe('HomePage', () => {
  it('waits for the session before choosing a page', () => {
    renderHome({ status: 'loading' })
    expect(screen.getByText('Checking your session…')).toBeTruthy()
  })

  it('sends a signed-in user straight to their projects', () => {
    renderHome(signedIn())
    expect(screen.getByText('your projects')).toBeTruthy()
  })

  it('shows visitors what JoinDB does, with a way to sign in', async () => {
    renderHome({ status: 'signed-out' })
    expect(
      await screen.findByRole('heading', { level: 1, name: 'See how a database really works.' }),
    ).toBeTruthy()
    for (const name of ['Sign in', 'Get started free']) {
      for (const link of screen.getAllByRole('link', { name })) {
        expect(link.getAttribute('href')).toBe('/sign-in')
      }
    }
    // The footer links to the source on GitHub.
    const footer = screen.getByRole('contentinfo')
    expect(within(footer).getByRole('link', { name: 'View on GitHub' }).getAttribute('href')).toBe(
      'https://github.com/zevrik/JoinDB',
    )
    expect(within(footer).getByRole('link', { name: 'Live demo' }).getAttribute('href')).toBe(
      '/#demo',
    )
    const tools = screen.getByRole('region', { name: 'Seven tools, one project' })
    expect(within(tools).getAllByRole('listitem')).toHaveLength(7)
  })

  it('runs the normalize demo on the home page', async () => {
    renderHome({ status: 'signed-out' })
    const demo = await screen.findByRole('region', { name: 'Live demo: normalize a table' })
    expect(within(demo).getByText('Split 0 of 3')).toBeTruthy()
    fireEvent.click(within(demo).getByRole('button', { name: 'Split' }))
    expect(within(demo).getByText('Split 1 of 3')).toBeTruthy()
    expect(within(demo).getByRole('region', { name: 'Table courses' })).toBeTruthy()
  })
})
