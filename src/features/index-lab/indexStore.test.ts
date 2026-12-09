import { describe, expect, it } from 'vitest'
import { createIndexStore } from './indexStore'

describe('indexStore', () => {
  it('adds each index once and removes it again', () => {
    const store = createIndexStore()
    const index = { tableId: 't', columnId: 'c' }
    store.getState().addIndex(index)
    store.getState().addIndex({ ...index })
    expect(store.getState().indexes).toEqual([index])
    store.getState().removeIndex({ ...index })
    expect(store.getState().indexes).toEqual([])
  })
})
