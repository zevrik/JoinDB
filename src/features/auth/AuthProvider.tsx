import {
  GithubAuthProvider,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { firebaseAuth, missingFirebaseEnv } from '../../lib/firebase'
import {
  AuthContext,
  type AppUser,
  type AuthContextValue,
  type AuthProviderId,
  type AuthState,
} from './authContext'

function toAppUser(user: User): AppUser {
  return {
    uid: user.uid,
    displayName: user.displayName,
    email: user.email,
    photoURL: user.photoURL,
  }
}

function createProvider(id: AuthProviderId): GoogleAuthProvider | GithubAuthProvider {
  return id === 'google' ? new GoogleAuthProvider() : new GithubAuthProvider()
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(
    firebaseAuth ? { status: 'loading' } : { status: 'signed-out' },
  )

  // Set while this tab signs out, so the signed-out state can say the user chose it.
  const signingOut = useRef(false)

  useEffect(() => {
    if (!firebaseAuth) return
    return onAuthStateChanged(firebaseAuth, (user) => {
      if (user) {
        setState({ status: 'signed-in', user: toAppUser(user) })
        return
      }
      setState(
        signingOut.current ? { status: 'signed-out', byUser: true } : { status: 'signed-out' },
      )
      signingOut.current = false
    })
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      configured: firebaseAuth !== null,
      missingConfig: missingFirebaseEnv,
      signInWith: async (provider) => {
        if (!firebaseAuth) throw new Error('Firebase is not configured')
        await signInWithPopup(firebaseAuth, createProvider(provider))
      },
      signOut: async () => {
        if (!firebaseAuth) return
        signingOut.current = true
        try {
          await firebaseSignOut(firebaseAuth)
        } catch (error) {
          signingOut.current = false
          throw error
        }
      },
    }),
    [state],
  )

  return <AuthContext value={value}>{children}</AuthContext>
}
