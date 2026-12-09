import { describe, expect, it } from 'vitest'
import type { Column, Table } from '../../engine/schema/types'
import { choiceOf, GENERATOR_GROUPS, specForChoice } from './generatorChoices'

const column: Column = {
  id: 'c1',
  name: 'price',
  dataType: 'DECIMAL(10, 2)',
  primaryKey: false,
  unique: false,
  notNull: true,
  defaultValue: null,
  references: null,
}
const table: Table = { id: 't1', name: 'products', columns: [column] }

describe('generator choices', () => {
  it('offers every choice once', () => {
    const values = GENERATOR_GROUPS.flatMap((group) => group.choices.map((choice) => choice.value))
    expect(new Set(values).size).toBe(values.length)
    expect(values).toContain('fake:email')
  })

  it('round-trips a spec through its menu value', () => {
    for (const value of ['sequence', 'number', 'date', 'pick', 'boolean', 'uuid', 'fake:city']) {
      expect(choiceOf(specForChoice(value, table, column))).toBe(value)
    }
  })

  it('starts from the guessed settings when the choice matches the guess', () => {
    expect(specForChoice('number', table, column)).toEqual({
      kind: 'number',
      min: 1,
      max: 500,
      decimals: 2,
      skew: 'realistic',
    })
  })
})
