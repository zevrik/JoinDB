import { useCallback, useEffect, useRef, useState } from 'react'

/** Multipliers offered in the speed menu. */
export const SPEEDS = [0.5, 1, 2, 5, 20, 100] as const
export type Speed = (typeof SPEEDS)[number]

/** Steps per second at 1×: slow enough to follow one row at a time. */
const BASE_STEPS_PER_SECOND = 4

export type Playback = {
  /** Steps applied so far: 0 is before the first step, `total` is the end. */
  position: number
  playing: boolean
  speed: Speed
  play: () => void
  pause: () => void
  toggle: () => void
  stepForward: () => void
  stepBack: () => void
  seek: (position: number) => void
  setSpeed: (speed: Speed) => void
}

/** Which run the timeline is over, and whether it should start playing from step 1. */
export type PlaybackRun = { id: number; autoplay: boolean }

/**
 * A video-style timeline over `total` steps. It resets whenever the run changes: to step 0 and
 * playing when the run asks for autoplay, otherwise to the end, which shows the final state (after
 * an index change, or coming back to a run after switching tabs).
 */
export function usePlayback(total: number, run: PlaybackRun): Playback {
  const [position, setPosition] = useState(run.autoplay ? 0 : total)
  const [playing, setPlaying] = useState(run.autoplay && total > 0)
  const [speed, setSpeed] = useState<Speed>(1)
  const [lastRun, setLastRun] = useState(run.id)
  const carry = useRef(0)

  if (run.id !== lastRun) {
    setLastRun(run.id)
    setPosition(run.autoplay ? 0 : total)
    setPlaying(run.autoplay && total > 0)
  }

  useEffect(() => {
    if (!playing) return
    let frame = 0
    let last = performance.now()
    carry.current = 0
    const tick = (now: number) => {
      carry.current += ((now - last) / 1000) * BASE_STEPS_PER_SECOND * speed
      last = now
      const whole = Math.floor(carry.current)
      if (whole > 0) {
        carry.current -= whole
        setPosition((current) => Math.min(total, current + whole))
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, speed, total])

  // Reaching the end stops playback.
  if (playing && position >= total) setPlaying(false)

  const seek = useCallback(
    (next: number) => setPosition(Math.min(total, Math.max(0, Math.round(next)))),
    [total],
  )

  return {
    position,
    playing,
    speed,
    play: () => {
      if (position >= total) setPosition(0)
      setPlaying(total > 0)
    },
    pause: () => setPlaying(false),
    toggle: () => {
      if (playing) setPlaying(false)
      else {
        if (position >= total) setPosition(0)
        setPlaying(total > 0)
      }
    },
    stepForward: () => {
      setPlaying(false)
      seek(position + 1)
    },
    stepBack: () => {
      setPlaying(false)
      seek(position - 1)
    },
    seek: (next) => {
      setPlaying(false)
      seek(next)
    },
    setSpeed,
  }
}
