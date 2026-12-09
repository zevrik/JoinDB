import { useEffect, useRef } from 'react'
import type { Playback } from './usePlayback'

/** Elements that already use these keys themselves. */
const OWNS_KEYS = 'input, textarea, select, button, [contenteditable], [role="textbox"]'

/** Space plays or pauses, the arrow keys step: unless the focus is in something that types. */
export function useKeyboardControls(playback: Playback) {
  // The playback object changes every frame while playing; listen once and read the latest.
  const latest = useRef(playback)
  useEffect(() => {
    latest.current = playback
  })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return
      if (event.target instanceof Element && event.target.closest(OWNS_KEYS)) return
      const current = latest.current
      const action =
        event.key === ' '
          ? current.toggle
          : event.key === 'ArrowRight'
            ? current.stepForward
            : event.key === 'ArrowLeft'
              ? current.stepBack
              : null
      if (!action) return
      event.preventDefault()
      action()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
