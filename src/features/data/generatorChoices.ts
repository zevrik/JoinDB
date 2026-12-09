import { typeAffinity } from '../../engine/data/columnTypes'
import { defaultGenerator, DEFAULT_DATE_RANGE } from '../../engine/data/defaults'
import { FAKE_PRESETS } from '../../engine/data/fakePresets'
import { FAKE_PRESET_IDS, type FakePreset, type GeneratorSpec } from '../../engine/data/types'
import type { Column, Table } from '../../engine/schema/types'

export type GeneratorChoice = { value: string; label: string }

/** The generator menu, grouped. A choice's value is a kind, or `fake:<preset>`. */
export const GENERATOR_GROUPS: { label: string; choices: GeneratorChoice[] }[] = [
  {
    label: 'Keys',
    choices: [
      { value: 'sequence', label: 'Sequence (1, 2, 3…)' },
      { value: 'uuid', label: 'UUID' },
    ],
  },
  {
    label: 'Values',
    choices: [
      { value: 'number', label: 'Number range' },
      { value: 'date', label: 'Date range' },
      { value: 'pick', label: 'Pick from list' },
      { value: 'boolean', label: 'True / false' },
    ],
  },
  {
    label: 'Fake data',
    choices: FAKE_PRESET_IDS.map((id) => ({ value: `fake:${id}`, label: FAKE_PRESETS[id].label })),
  },
]

export function choiceOf(spec: GeneratorSpec): string {
  return spec.kind === 'fake' ? `fake:${spec.preset}` : spec.kind
}

function isFakePreset(value: string): value is FakePreset {
  return (FAKE_PRESET_IDS as readonly string[]).includes(value)
}

/** The settings a newly picked generator starts with: the guessed ones when they match. */
export function specForChoice(choice: string, table: Table, column: Column): GeneratorSpec {
  const guess = defaultGenerator(table, column)
  if (choiceOf(guess) === choice) return guess

  if (choice.startsWith('fake:')) {
    const preset = choice.slice('fake:'.length)
    return { kind: 'fake', preset: isFakePreset(preset) ? preset : 'words' }
  }
  switch (choice) {
    case 'sequence':
      return { kind: 'sequence', start: 1 }
    case 'uuid':
      return { kind: 'uuid' }
    case 'date':
      return { kind: 'date', ...DEFAULT_DATE_RANGE }
    case 'pick':
      return { kind: 'pick', values: ['red', 'green', 'blue'], skew: 'even' }
    case 'boolean':
      return { kind: 'boolean' }
    default: {
      const decimals = typeAffinity(column.dataType) === 'decimal' ? 2 : 0
      return { kind: 'number', min: 1, max: 1000, decimals, skew: 'even' }
    }
  }
}
