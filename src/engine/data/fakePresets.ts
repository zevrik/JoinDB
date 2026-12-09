import type { Faker } from '@faker-js/faker'
import type { FakePreset } from './types'

type PresetDefinition = {
  label: string
  generate: (faker: Faker) => string
}

/** The faker-backed generators offered for text columns. */
export const FAKE_PRESETS: Record<FakePreset, PresetDefinition> = {
  fullName: { label: 'Full name', generate: (f) => f.person.fullName() },
  firstName: { label: 'First name', generate: (f) => f.person.firstName() },
  lastName: { label: 'Last name', generate: (f) => f.person.lastName() },
  email: { label: 'Email', generate: (f) => f.internet.email().toLowerCase() },
  username: { label: 'Username', generate: (f) => f.internet.username() },
  phone: { label: 'Phone', generate: (f) => f.phone.number() },
  city: { label: 'City', generate: (f) => f.location.city() },
  country: { label: 'Country', generate: (f) => f.location.country() },
  company: { label: 'Company', generate: (f) => f.company.name() },
  productName: { label: 'Product name', generate: (f) => f.commerce.productName() },
  words: { label: 'Words', generate: (f) => f.lorem.words({ min: 1, max: 3 }) },
  sentence: { label: 'Sentence', generate: (f) => f.lorem.sentence() },
  url: { label: 'URL', generate: (f) => f.internet.url() },
}

/**
 * Makes a duplicate unique by adding a number. Emails get it before the `@`, so they stay emails.
 */
export function withSuffix(preset: FakePreset, value: string, n: number): string {
  if (preset === 'email') {
    const at = value.lastIndexOf('@')
    if (at > 0) return `${value.slice(0, at)}${n}${value.slice(at)}`
  }
  if (preset === 'url') return `${value.replace(/\/+$/, '')}/${n}`
  return `${value} ${n}`
}
