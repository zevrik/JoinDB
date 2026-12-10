const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent)

/** How the platform writes a shortcut: ⌘S and ⌥1 on a Mac, Ctrl+S and Alt+1 elsewhere. */
export function shortcutLabel(modifier: 'mod' | 'alt', key: string): string {
  if (IS_MAC) return `${modifier === 'mod' ? '⌘' : '⌥'}${key}`
  return `${modifier === 'mod' ? 'Ctrl' : 'Alt'}+${key}`
}
