import { describe, expect, it } from 'vitest'
import { pageKey, projectPath, ROUTES, safeRedirectPath, sharePath } from './routes'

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
    ['the home page, which only sends signed-in users on', { from: ROUTES.home }],
  ])('falls back to the projects dashboard for %s', (_label, state) => {
    expect(safeRedirectPath(state)).toBe(ROUTES.projects)
  })

  it('returns to the project that was open, so sign-in lands back on it', () => {
    expect(safeRedirectPath({ from: '/projects/abc?tab=data' })).toBe('/projects/abc?tab=data')
  })
})

describe('projectPath', () => {
  it('puts a saved project id in the path, and a new project at /projects/new', () => {
    expect(projectPath('Ab12')).toBe('/projects/Ab12')
    expect(projectPath(null)).toBe(ROUTES.newProject)
  })

  it('escapes anything that is not a plain id', () => {
    expect(projectPath('a/b')).toBe('/projects/a%2Fb')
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

describe('pageKey', () => {
  it('gives every workspace URL one key, so saving or switching project keeps the page', () => {
    expect(pageKey('/projects/new')).toBe(pageKey('/projects/abc'))
    expect(pageKey('/projects')).not.toBe(pageKey('/projects/abc'))
    expect(pageKey('/')).toBe('/')
  })
})
