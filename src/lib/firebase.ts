import { initializeApp } from 'firebase/app'
import { getAuth, type Auth } from 'firebase/auth'
import { readFirebaseConfig } from './firebaseConfig'

const result = readFirebaseConfig(import.meta.env)

/** `null` when the VITE_FIREBASE_* env vars are not set; the sign-in page explains what is missing. */
export const firebaseAuth: Auth | null = result.ok ? getAuth(initializeApp(result.config)) : null

export const missingFirebaseEnv: readonly string[] = result.ok ? [] : result.missing
