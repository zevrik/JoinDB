const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent)

/** How the platform writes a shortcut: ⌘S and ⌥1 on a Mac, Ctrl+S and Alt+1 elsewhere. */
export function shortcutLabel(modifier: 'mod' | 'alt', key: string): string {
  if (IS_MAC) return `${modifier === 'mod' ? '⌘' : '⌥'}${key}`
  return `${modifier === 'mod' ? 'Ctrl' : 'Alt'}+${key}`
}

/** Elements that use plain keys (Space, arrows, ?) themselves. */
const OWNS_KEYS = 'input, textarea, select, button, [contenteditable], [role="textbox"]'

/** True when a plain-key shortcut should leave this key alone, because the focus types or acts on it. */
export function ownsKeys(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(OWNS_KEYS) !== null
}
