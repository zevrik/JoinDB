import { createContext } from 'react'

export type AuthProviderId = 'google' | 'github'

/** The app's own user shape, so Firebase types do not leak into the rest of the UI. */
export type AppUser = {
  uid: string
  displayName: string | null
  email: string | null
  photoURL: string | null
}

export type AuthState =
  | { status: 'loading' }
  /** `byUser`: the user pressed Sign out in this tab, so pages send them home, not to sign-in. */
  | { status: 'signed-out'; byUser?: true }
  | { status: 'signed-in'; user: AppUser }

export type AuthContextValue = {
  state: AuthState
  /** False when the VITE_FIREBASE_* env vars are missing. */
  configured: boolean
  missingConfig: readonly string[]
  signInWith: (provider: AuthProviderId) => Promise<void>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
