import { describe, expect, it } from 'vitest'
import { describeAuthError } from './authErrors'

describe('describeAuthError', () => {
  it.each(['auth/popup-closed-by-user', 'auth/cancelled-popup-request'])(
    'stays silent when the user cancels (%s)',
    (code) => {
      expect(describeAuthError({ code })).toBeNull()
    },
  )

  it('explains a blocked pop-up', () => {
    expect(describeAuthError({ code: 'auth/popup-blocked' })).toMatch(/pop-up/)
  })

  it('explains a provider that is not enabled', () => {
    expect(describeAuthError({ code: 'auth/operation-not-allowed' })).toMatch(/not enabled/)
  })

  it.each([new Error('boom'), 'oops', null, { code: 42 }])(
    'falls back to a generic message for %s',
    (error) => {
      expect(describeAuthError(error)).toBe('Sign-in failed. Please try again.')
    },
  )
})
