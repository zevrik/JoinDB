import { describe, expect, it } from 'vitest'
import { changedLines } from './lineDiff'

const lines = (...parts: string[]) => parts.join('\n')

describe('changedLines', () => {
  it('returns nothing when the text is the same', () => {
    expect(changedLines('a\nb', 'a\nb')).toEqual([])
  })

  it('marks a modified line', () => {
    expect(changedLines(lines('a', 'b', 'c'), lines('a', 'B', 'c'))).toEqual([2])
  })

  it('marks only inserted lines, not everything after them', () => {
    expect(changedLines(lines('a', 'b', 'c'), lines('a', 'x', 'y', 'b', 'c'))).toEqual([2, 3])
  })

  it('marks nothing for a pure deletion', () => {
    expect(changedLines(lines('a', 'b', 'c'), lines('a', 'c'))).toEqual([])
  })

  it('marks every line when starting from empty', () => {
    expect(changedLines('', lines('a', 'b'))).toEqual([1, 2])
  })

  it('handles very large inputs with the prefix/suffix fallback', () => {
    const big = Array.from({ length: 1500 }, (_, i) => `line ${i}`)
    const edited = [...big]
    edited[700] = 'changed'
    expect(changedLines(big.join('\n'), edited.join('\n'))).toEqual([701])
  })
})
