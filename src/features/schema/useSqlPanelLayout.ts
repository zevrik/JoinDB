import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  PANEL_LAYOUT_STORAGE_KEY,
  maxPanelWidth,
  parsePanelLayout,
  resolvePanelWidth,
  type PanelLayout,
} from './sqlPanelLayout'

function readSavedLayout(): PanelLayout {
  try {
    return parsePanelLayout(window.localStorage.getItem(PANEL_LAYOUT_STORAGE_KEY))
  } catch {
    // Storage can be blocked (private mode, sandboxed frames); the default layout still works.
    return parsePanelLayout(null)
  }
}

/**
 * Open state and width of the SQL panel, remembered between visits. The width is clamped to the
 * studio's current size, so a smaller window never squeezes the canvas below its minimum.
 */
export function useSqlPanelLayout() {
  const studioRef = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState(readSavedLayout)
  const [studioWidth, setStudioWidth] = useState(() => window.innerWidth)

  useLayoutEffect(() => {
    const studio = studioRef.current
    if (!studio) return
    const measure = () => setStudioWidth(studio.getBoundingClientRect().width)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(studio)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    try {
      window.localStorage.setItem(PANEL_LAYOUT_STORAGE_KEY, JSON.stringify(layout))
    } catch {
      // Not saving the layout is harmless.
    }
  }, [layout])

  const setOpen = useCallback((open: boolean) => setLayout((l) => ({ ...l, open })), [])
  const setWidth = useCallback((width: number) => setLayout((l) => ({ ...l, width })), [])
  const resetWidth = useCallback(() => setLayout((l) => ({ ...l, width: null })), [])

  return {
    studioRef,
    open: layout.open,
    width: resolvePanelWidth(layout.width, studioWidth),
    maxWidth: maxPanelWidth(studioWidth),
    setOpen,
    setWidth,
    resetWidth,
  }
}
