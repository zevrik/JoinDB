import { describe, expect, it } from 'vitest'
import { minimalChange, type TextChange } from './minimalChange'

function apply(text: string, change: TextChange): string {
  return text.slice(0, change.from) + change.insert + text.slice(change.to)
}

describe('minimalChange', () => {
  it.each([
    ['change in the middle', 'id INTEGER,', 'id BIGINT,'],
    ['insert at the end', 'a', 'ab'],
    ['delete at the start', 'xab', 'ab'],
    ['repeated characters', 'aaaa', 'aaa'],
    ['from empty', '', 'CREATE TABLE t (id INT);'],
    ['to empty', 'abc', ''],
  ])('touches only the differing part: %s', (_label, current, next) => {
    const change = minimalChange(current, next)
    expect(apply(current, change)).toBe(next)
  })

  it('keeps the shared prefix and suffix out of the change', () => {
    expect(minimalChange('  name TEXT,\n', '  name VARCHAR(80),\n')).toEqual({
      from: 7,
      to: 11,
      insert: 'VARCHAR(80)',
    })
  })
})
