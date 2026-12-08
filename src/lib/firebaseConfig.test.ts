import { describe, expect, it } from 'vitest'
import { readFirebaseConfig } from './firebaseConfig'

const FULL_ENV = {
  VITE_FIREBASE_API_KEY: 'key',
  VITE_FIREBASE_AUTH_DOMAIN: 'joindb.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'joindb',
  VITE_FIREBASE_STORAGE_BUCKET: 'joindb.appspot.com',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '123',
  VITE_FIREBASE_APP_ID: '1:123:web:abc',
}

describe('readFirebaseConfig', () => {
  it('maps every env var to the Firebase config', () => {
    expect(readFirebaseConfig(FULL_ENV)).toEqual({
      ok: true,
      config: {
        apiKey: 'key',
        authDomain: 'joindb.firebaseapp.com',
        projectId: 'joindb',
        storageBucket: 'joindb.appspot.com',
        messagingSenderId: '123',
        appId: '1:123:web:abc',
      },
    })
  })

  it('reports every missing or blank key', () => {
    const env = { ...FULL_ENV, VITE_FIREBASE_API_KEY: '  ', VITE_FIREBASE_APP_ID: undefined }
    expect(readFirebaseConfig(env)).toEqual({
      ok: false,
      missing: ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_APP_ID'],
    })
  })

  it('trims surrounding whitespace', () => {
    const result = readFirebaseConfig({ ...FULL_ENV, VITE_FIREBASE_PROJECT_ID: ' joindb \n' })
    expect(result.ok && result.config.projectId).toBe('joindb')
  })
})
