import { describe, expect, it } from 'vitest'
import { nextFreePosition, type XYPosition } from './layout'

describe('nextFreePosition', () => {
  it('fills a three-wide grid left to right, then the next row', () => {
    const taken: XYPosition[] = []
    for (let i = 0; i < 4; i += 1) taken.push(nextFreePosition(taken))
    expect(taken).toEqual([
      { x: 40, y: 40 },
      { x: 340, y: 40 },
      { x: 640, y: 40 },
      { x: 40, y: 300 },
    ])
  })

  it('skips cells that a dragged card now covers', () => {
    expect(nextFreePosition([{ x: 60, y: 50 }])).toEqual({ x: 340, y: 40 })
  })

  it('reuses a cell freed by a card that moved away', () => {
    expect(nextFreePosition([{ x: 340, y: 40 }])).toEqual({ x: 40, y: 40 })
  })
})
