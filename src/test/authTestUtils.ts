import { vi } from 'vitest'
import type { AppUser, AuthContextValue, AuthState } from '../features/auth/authContext'

export const TEST_USER: AppUser = {
  uid: 'user-1',
  displayName: 'Ada Lovelace',
  email: 'ada@example.com',
  photoURL: null,
}

export function signedIn(user: AppUser = TEST_USER): AuthState {
  return { status: 'signed-in', user }
}

/** A fake auth context: tests pick the state and get spy functions for the actions. */
export function makeAuthValue(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    state: { status: 'signed-out' },
    configured: true,
    missingConfig: [],
    signInWith: vi.fn(() => Promise.resolve()),
    signOut: vi.fn(() => Promise.resolve()),
    ...overrides,
  }
}
