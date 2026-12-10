import { useNodesInitialized, useReactFlow, useViewportStore } from '@xyflow/react'
import { useReducedMotion } from 'motion/react'
import { useEffect, useRef, type RefObject } from 'react'
import { FIT_DURATION_MS, FIT_VIEW_OPTIONS, shouldRefit } from './viewportFit'

type ViewportFitterProps = {
  tableIds: readonly string[]
  /**
   * While true, the view stays fitted as the canvas changes size (the SQL panel sliding or being
   * resized, the window resizing). A fit turns it on; the owner turns it off when the user pans or zooms.
   */
  followRef: RefObject<boolean>
}

/**
 * Frames the canvas on first show and whenever tables arrive in bulk. It waits until React Flow has
 * measured the cards, so the fit uses their real size and the canvas's own area, not the window.
 * Opening the canvas on existing tables frames them instantly; later fits glide. Render inside <ReactFlow>.
 */
export function ViewportFitter({ tableIds, followRef }: ViewportFitterProps) {
  const { fitView, getNodes } = useReactFlow()
  const nodesInitialized = useNodesInitialized()
  const reduceMotion = useReducedMotion()
  // Starting from "no tables" makes the first render with tables count as a bulk arrival.
  const previousIds = useRef<readonly string[]>([])
  const pending = useRef<readonly string[] | null>(null)
  // A canvas that opens on existing tables should not glide in from the origin.
  const animateNext = useRef(tableIds.length === 0)

  useEffect(() => {
    if (shouldRefit(previousIds.current, tableIds)) pending.current = tableIds
    previousIds.current = tableIds
  }, [tableIds])

  useEffect(() => {
    const target = pending.current
    if (!target || !nodesInitialized) return
    // The node list catches up with the store one render later; fit only once it holds every table.
    const nodeIds = new Set(getNodes().map((node) => node.id))
    if (nodeIds.size !== target.length || !target.every((id) => nodeIds.has(id))) return
    pending.current = null
    const animate = animateNext.current && !reduceMotion
    animateNext.current = true
    followRef.current = true
    void fitView({ ...FIT_VIEW_OPTIONS, duration: animate ? FIT_DURATION_MS : 0 })
  }, [nodesInitialized, tableIds, fitView, getNodes, reduceMotion, followRef])

  useFollowFit(followRef)

  return null
}

/** Refits, without animation, each time the canvas changes size while following is on. */
function useFollowFit(followRef: RefObject<boolean>) {
  const { fitView } = useReactFlow()
  const width = useViewportStore((state) => state.width)
  const height = useViewportStore((state) => state.height)

  useEffect(() => {
    if (followRef.current && width > 0 && height > 0) {
      void fitView({ ...FIT_VIEW_OPTIONS, duration: 0 })
    }
  }, [width, height, fitView, followRef])
}
