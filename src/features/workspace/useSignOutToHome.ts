import { useAuth } from '../auth/useAuth'
import { clearWorkspace, hasUnsavedChanges } from '../projects'

/**
 * Signs out; the page then goes to the home page, not the sign-in page (RequireAuth). Unsaved
 * work is asked about first, and the workspace is emptied, so the next person on this browser
 * sees none of it.
 */
export function useSignOutToHome(): () => Promise<void> {
  const { signOut } = useAuth()

  return async () => {
    if (
      (await hasUnsavedChanges()) &&
      !window.confirm('The open project has unsaved changes. Sign out and lose them?')
    ) {
      return
    }
    try {
      await signOut()
      await clearWorkspace()
    } catch (error) {
      console.error('Sign-out failed', error)
    }
  }
}
