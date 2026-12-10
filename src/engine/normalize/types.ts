/**
 * The normalization helper's engine: functional dependencies, keys, normal forms, and step-by-step
 * decomposition. Attributes are column names. Pure and deterministic.
 */

/** `lhs -> rhs`: rows that agree on every `lhs` column also agree on every `rhs` column. */
export type Fd = { lhs: readonly string[]; rhs: readonly string[] }

export const NORMAL_FORMS = ['1NF', '2NF', '3NF', 'BCNF'] as const
export type NormalForm = (typeof NORMAL_FORMS)[number]

/** The forms a decomposition can aim for. */
export type TargetForm = Exclude<NormalForm, '1NF'>

export type Relation = { name: string; attributes: readonly string[] }

/** One reason a relation misses a normal form: `fd` is the dependency that breaks it. */
export type Violation = { form: TargetForm; fd: Fd; reason: string }

export type Analysis = {
  relation: Relation
  /** The dependencies that hold within this relation, as a minimal cover with one column on the right. */
  fds: Fd[]
  keys: string[][]
  /** Columns that belong to some candidate key. */
  prime: string[]
  /** The highest normal form the relation is in. */
  form: NormalForm
  violations: Violation[]
}

export type DecompositionStep = {
  target: TargetForm
  /** The relations before and after this split. */
  before: Relation[]
  after: Relation[]
  /** The relation that was split, and the two it became. */
  split: Relation
  created: Relation
  kept: Relation
  because: Violation
  explanation: string
}

export class NormalizeError extends Error {
  /** 1-based line of the problem in the dependency text, when there is one. */
  readonly line: number | null
  constructor(message: string, line: number | null = null) {
    super(message)
    this.name = 'NormalizeError'
    this.line = line
  }
}
