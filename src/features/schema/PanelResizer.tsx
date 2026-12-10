import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import styles from './PanelResizer.module.css'
import { MIN_PANEL_WIDTH, RESIZE_STEP } from './sqlPanelLayout'

type PanelResizerProps = {
  /** Current panel width in pixels. */
  width: number
  maxWidth: number
  controls: string
  onResize: (width: number) => void
  onReset: () => void
  onDraggingChange: (dragging: boolean) => void
}

const clamp = (value: number, max: number) =>
  Math.round(Math.min(Math.max(value, MIN_PANEL_WIDTH), max))

/**
 * The divider between the canvas and the SQL panel. Dragging it left widens the panel. Arrow keys,
 * Home and End do the same from the keyboard, and a double-click restores the default split.
 */
export function PanelResizer({
  width,
  maxWidth,
  controls,
  onResize,
  onReset,
  onDraggingChange,
}: PanelResizerProps) {
  const drag = useRef<{ startX: number; startWidth: number } | null>(null)

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { startX: event.clientX, startWidth: width }
    onDraggingChange(true)
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current
    if (!start) return
    onResize(clamp(start.startWidth + start.startX - event.clientX, maxWidth))
  }

  const endDrag = () => {
    if (!drag.current) return
    drag.current = null
    onDraggingChange(false)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next =
      event.key === 'ArrowLeft'
        ? width + RESIZE_STEP
        : event.key === 'ArrowRight'
          ? width - RESIZE_STEP
          : event.key === 'Home'
            ? MIN_PANEL_WIDTH
            : event.key === 'End'
              ? maxWidth
              : null
    if (next === null) return
    event.preventDefault()
    onResize(clamp(next, maxWidth))
  }

  return (
    <div
      className={styles.resizer}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize SQL panel"
      aria-controls={controls}
      aria-valuenow={width}
      aria-valuemin={MIN_PANEL_WIDTH}
      aria-valuemax={maxWidth}
      tabIndex={0}
      title="Drag to resize. Double-click to reset."
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      onKeyDown={handleKeyDown}
      onDoubleClick={onReset}
    />
  )
}
