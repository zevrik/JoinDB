import { useSyncExternalStore } from 'react'

export type Theme = 'dark' | 'light'

/** Where the choice is kept; index.html reads the same key before the first paint. */
export const THEME_STORAGE_KEY = 'joindb-theme'

/** The browser chrome colour for each theme: the --color-bg token of each. */
const THEME_COLOR: Record<Theme, string> = { dark: '#0b0d16', light: '#f4f5fb' }

const listeners = new Set<() => void>()

/** The theme on the page now. Dark unless light was chosen. */
export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
}

/** Switches the whole app's colours and remembers the choice on this device. */
export function setTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme])
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Storage can be blocked (private modes); the theme still applies until the page reloads.
  }
  listeners.forEach((listener) => listener())
}

export function toggleTheme(): void {
  setTheme(currentTheme() === 'dark' ? 'light' : 'dark')
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The current theme, re-rendering when it changes anywhere in the app. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme, () => 'dark')
}
