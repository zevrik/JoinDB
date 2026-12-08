export type FirebaseWebConfig = {
  apiKey: string
  authDomain: string
  projectId: string
  storageBucket: string
  messagingSenderId: string
  appId: string
}

export type FirebaseConfigResult =
  { ok: true; config: FirebaseWebConfig } | { ok: false; missing: readonly string[] }

const ENV_KEYS = {
  apiKey: 'VITE_FIREBASE_API_KEY',
  authDomain: 'VITE_FIREBASE_AUTH_DOMAIN',
  projectId: 'VITE_FIREBASE_PROJECT_ID',
  storageBucket: 'VITE_FIREBASE_STORAGE_BUCKET',
  messagingSenderId: 'VITE_FIREBASE_MESSAGING_SENDER_ID',
  appId: 'VITE_FIREBASE_APP_ID',
} as const satisfies Record<keyof FirebaseWebConfig, string>

/** Reads the Firebase web config from Vite env vars, reporting every missing key at once. */
export function readFirebaseConfig(env: Readonly<Record<string, unknown>>): FirebaseConfigResult {
  const missing: string[] = []
  const read = (key: string): string => {
    const value = env[key]
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
    missing.push(key)
    return ''
  }

  const config: FirebaseWebConfig = {
    apiKey: read(ENV_KEYS.apiKey),
    authDomain: read(ENV_KEYS.authDomain),
    projectId: read(ENV_KEYS.projectId),
    storageBucket: read(ENV_KEYS.storageBucket),
    messagingSenderId: read(ENV_KEYS.messagingSenderId),
    appId: read(ENV_KEYS.appId),
  }

  return missing.length > 0 ? { ok: false, missing } : { ok: true, config }
}
