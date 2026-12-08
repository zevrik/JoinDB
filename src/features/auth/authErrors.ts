function errorCode(error: unknown): string | null {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return typeof error.code === 'string' ? error.code : null
  }
  return null
}

/**
 * Turns a Firebase Auth error into a message for the user.
 * Returns `null` when the user simply closed the pop-up: that is not an error worth showing.
 */
export function describeAuthError(error: unknown): string | null {
  switch (errorCode(error)) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return null
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in pop-up. Allow pop-ups for this site and try again.'
    case 'auth/account-exists-with-different-credential':
      return 'An account with this email already uses a different sign-in method. Sign in with that one instead.'
    case 'auth/unauthorized-domain':
      return 'This domain is not authorised for sign-in. Add it in Firebase console > Authentication > Settings > Authorised domains.'
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled. Turn it on in Firebase console > Authentication > Sign-in method.'
    case 'auth/network-request-failed':
      return 'Network error. Check your connection and try again.'
    default:
      return 'Sign-in failed. Please try again.'
  }
}
