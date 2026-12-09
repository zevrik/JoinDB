import { describe, expect, it } from 'vitest'
import { createDataStore } from './dataStore'

describe('dataStore', () => {
  it('starts from the seed source and draws a new seed on request', () => {
    const seeds = [11, 22]
    const store = createDataStore(() => seeds.shift() ?? 0)
    expect(store.getState().seed).toBe(11)
    store.getState().newSeed()
    expect(store.getState().seed).toBe(22)
  })

  it('keeps seeds inside the unsigned 32-bit range', () => {
    const store = createDataStore(() => 1)
    store.getState().setSeed(-5)
    expect(store.getState().seed).toBe(0)
    store.getState().setSeed(2 ** 40)
    expect(store.getState().seed).toBe(0xffff_ffff)
    store.getState().setSeed(12.7)
    expect(store.getState().seed).toBe(12)
  })

  it('clamps row counts and stores generator overrides by id', () => {
    const store = createDataStore(() => 1)
    store.getState().setRowCount('t1', 5_000_000)
    store.getState().setGenerator('c1', { kind: 'boolean' })
    expect(store.getState().rowCounts).toEqual({ t1: 1_000_000 })
    expect(store.getState().generators).toEqual({ c1: { kind: 'boolean' } })
  })
})
