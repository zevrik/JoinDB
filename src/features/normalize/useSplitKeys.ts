import { useEffect, useRef } from 'react'
import { ownsKeys } from '../../lib/shortcuts'

/** The right arrow makes the next split and the left arrow undoes one: unless the focus types. */
export function useSplitKeys(step: number, total: number, onStepChange: (step: number) => void) {
  const latest = useRef({ step, total, onStepChange })
  useEffect(() => {
    latest.current = { step, total, onStepChange }
  })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      if (ownsKeys(event.target)) return
      const current = latest.current
      const next =
        event.key === 'ArrowRight'
          ? current.step + 1
          : event.key === 'ArrowLeft'
            ? current.step - 1
            : null
      if (next === null || next < 0 || next > current.total) return
      event.preventDefault()
      current.onStepChange(next)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
