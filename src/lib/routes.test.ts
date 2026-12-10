import { describe, expect, it } from 'vitest'
import { ROUTES, safeRedirectPath, sharePath } from './routes'

describe('safeRedirectPath', () => {
  it('returns the saved app path', () => {
    expect(safeRedirectPath({ from: '/s/abc123' })).toBe('/s/abc123')
  })

  it.each([
    ['no state', undefined],
    ['null state', null],
    ['non-string from', { from: 42 }],
    ['absolute URL', { from: 'https://evil.example' }],
    ['protocol-relative URL', { from: '//evil.example' }],
    ['backslash trick', { from: '/\\evil.example' }],
    ['the sign-in page itself', { from: ROUTES.signIn }],
  ])('falls back to the workspace for %s', (_label, state) => {
    expect(safeRedirectPath(state)).toBe(ROUTES.workspace)
  })
})

describe('sharePath', () => {
  it('builds the link a visitor is sent back to after signing in', () => {
    const path = sharePath('Abc123Def456')
    expect(path).toBe('/share/Abc123Def456')
    expect(safeRedirectPath({ from: path })).toBe(path)
  })

  it('escapes anything that is not a plain id', () => {
    expect(sharePath('../x?y')).toBe('/share/..%2Fx%3Fy')
  })
})
