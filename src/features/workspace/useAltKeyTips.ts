import { useEffect, useRef, useState } from 'react'

type Mode = 'off' | 'held' | 'latched'

/** The tab index a number key picks (Digit1 is the first tab), or null. */
function pickedIndex(event: KeyboardEvent, count: number): number | null {
  const match = /^Digit([1-9])$/.exec(event.code)
  if (!match) return null
  const index = Number(match[1]) - 1
  return index < count ? index : null
}

/**
 * Key tips, as desktop apps show them: holding Alt shows each tab's number, and tapping Alt on
 * its own keeps them up until a number is pressed (it opens that tab), or Escape, another key or
 * a click puts them away. Alt + number still works in one go. Returns whether the tips show.
 */
export function useAltKeyTips(count: number, onPick: (index: number) => void): boolean {
  const [shown, setShown] = useState(false)
  const pick = useRef(onPick)
  useEffect(() => {
    pick.current = onPick
  })

  useEffect(() => {
    let mode: Mode = 'off'
    // True while Alt is down and no other key has been pressed with it.
    let altAlone = false
    const setMode = (next: Mode) => {
      mode = next
      setShown(next !== 'off')
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Alt') {
        if (event.ctrlKey || event.metaKey || event.repeat) return
        // A second tap puts the tips away.
        if (mode === 'latched') return setMode('off')
        altAlone = true
        return setMode('held')
      }
      altAlone = false
      // event.code, because Alt changes the character a key types on some layouts.
      const index = pickedIndex(event, count)

      if (event.altKey && !event.ctrlKey && !event.metaKey) {
        if (index === null) return
        event.preventDefault()
        pick.current(index)
        return
      }

      if (mode !== 'latched') return
      // Capture phase: the number or Escape goes to the tips, not to an editor or a dialog.
      if (index !== null && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        event.preventDefault()
        event.stopPropagation()
        pick.current(index)
      } else if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
      }
      setMode('off')
    }

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== 'Alt' || mode !== 'held') return
      if (altAlone) {
        // Keeps Firefox from opening its menu bar on a lone Alt.
        event.preventDefault()
        setMode('latched')
      } else {
        setMode('off')
      }
    }

    const hide = () => {
      if (mode !== 'off') setMode('off')
    }

    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    window.addEventListener('pointerdown', hide, true)
    // Alt + Tab to another window never sends the key up here.
    window.addEventListener('blur', hide)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
      window.removeEventListener('pointerdown', hide, true)
      window.removeEventListener('blur', hide)
    }
  }, [count])

  return shown
}
