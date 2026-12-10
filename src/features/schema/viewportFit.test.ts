import { describe, expect, it } from 'vitest'
import { shouldRefit } from './viewportFit'

describe('shouldRefit', () => {
  it('refits when tables appear on an empty canvas, as after loading the example', () => {
    expect(shouldRefit([], ['customers', 'orders', 'products'])).toBe(true)
  })

  it('refits when several tables arrive at once, as after pasting SQL', () => {
    expect(shouldRefit(['customers'], ['customers', 'orders', 'products'])).toBe(true)
  })

  it('refits when the schema is replaced, as after opening another project', () => {
    expect(shouldRefit(['a', 'b'], ['c', 'd'])).toBe(true)
  })

  it('keeps the view when one table is added by hand', () => {
    expect(shouldRefit(['customers'], ['customers', 'table_2'])).toBe(false)
  })

  it('keeps the view when tables are removed or nothing changed', () => {
    expect(shouldRefit(['a', 'b'], ['a'])).toBe(false)
    expect(shouldRefit(['a', 'b'], ['a', 'b'])).toBe(false)
    expect(shouldRefit(['a'], [])).toBe(false)
  })
})
