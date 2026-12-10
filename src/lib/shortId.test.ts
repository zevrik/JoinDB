import { describe, expect, it } from 'vitest'
import { SHORT_ID_PATTERN, shortId } from './shortId'

describe('shortId', () => {
  it('makes 12 letters and digits', () => {
    for (let i = 0; i < 50; i += 1) expect(shortId()).toMatch(SHORT_ID_PATTERN)
  })

  it('skips bytes that would make some letters more likely', () => {
    let call = 0
    const random = (bytes: Uint8Array) => {
      call += 1
      // First call: only biased bytes, so nothing is used; then plain zeros.
      bytes.fill(call === 1 ? 250 : 0)
      return bytes
    }
    expect(shortId(random)).toBe('AAAAAAAAAAAA')
    expect(call).toBe(2)
  })

  it('differs between calls', () => {
    expect(new Set(Array.from({ length: 100 }, () => shortId())).size).toBe(100)
  })
})
