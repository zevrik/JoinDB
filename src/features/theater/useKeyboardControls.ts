import { useEffect, useRef } from 'react'
import { ownsKeys } from '../../lib/shortcuts'
import type { Playback } from './usePlayback'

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
      if (ownsKeys(event.target)) return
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
