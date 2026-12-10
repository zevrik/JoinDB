import { closure, formatFd, order } from './fds'
import { analyze } from './normalForms'
import {
  NormalizeError,
  type Analysis,
  type DecompositionStep,
  type Fd,
  type Relation,
  type TargetForm,
  type Violation,
} from './types'

/** Which violations each target fixes, most basic first: 2NF problems go before 3NF ones. */
const FIXES: Record<TargetForm, readonly Violation['form'][]> = {
  '2NF': ['2NF'],
  '3NF': ['2NF', '3NF'],
  BCNF: ['2NF', '3NF', 'BCNF'],
}

/** No real table needs more splits than this; it only guards against a loop. */
const MAX_STEPS = 64

function plural(word: string): string {
  return /(s|x|sh|ch)$/.test(word)
    ? `${word}es`
    : /[^aeiou]y$/.test(word)
      ? `${word.slice(0, -1)}ies`
      : `${word}s`
}

/** A name for the table a split creates, after the columns that identify it: course_id gives courses. */
export function nameFor(lhs: readonly string[], taken: readonly string[]): string {
  const base =
    lhs.length === 1 ? plural((lhs[0] ?? 'part').replace(/_?id$/i, '') || 'part') : lhs.join('_')
  let name = base
  for (let suffix = 2; taken.includes(name); suffix += 1) name = `${base}_${suffix}`
  return name
}

/**
 * One split towards `target`, or null when every relation already meets it. The split takes the
 * first violating dependency `X -> …`: the columns X determines move to a new table keyed by X,
 * and X stays behind to join the two back together, so no row information is lost.
 */
export function decomposeStep(
  relations: readonly Relation[],
  fds: readonly Fd[],
  target: TargetForm,
  cache: Map<string, Analysis> = new Map(),
): DecompositionStep | null {
  // A table the last split left alone has the same analysis as before, so look it up once.
  const analysisOf = (relation: Relation) => {
    const key = relation.attributes.join('\u0000')
    const known = cache.get(key)
    if (known) return { ...known, relation }
    const fresh = analyze(relation, fds)
    cache.set(key, fresh)
    return fresh
  }
  for (const fixing of FIXES[target]) {
    for (const relation of relations) {
      const analysis = analysisOf(relation)
      const violation = analysis.violations.find((candidate) => candidate.form === fixing)
      if (!violation) continue

      const lhs = violation.fd.lhs
      const prime = new Set(analysis.prime)
      // For 2NF and 3NF only non-key columns move; BCNF moves whatever the left side determines.
      const moved = [...closure(lhs, analysis.fds)].filter(
        (name) =>
          relation.attributes.includes(name) &&
          !lhs.includes(name) &&
          (fixing === 'BCNF' || !prime.has(name)),
      )
      const columns = relation.attributes
      const created: Relation = {
        name: nameFor(
          lhs,
          relations.map((other) => other.name),
        ),
        attributes: order([...lhs, ...moved], columns),
      }
      const kept: Relation = {
        name: relation.name,
        attributes: columns.filter((name) => !moved.includes(name)),
      }
      const after = relations.flatMap((other) => (other === relation ? [kept, created] : [other]))
      return {
        target,
        before: [...relations],
        after,
        split: relation,
        created,
        kept,
        because: violation,
        explanation:
          `${violation.reason} So ${moved.join(', ')} move${moved.length === 1 ? 's' : ''} to ` +
          `${created.name}, keyed by ${lhs.join(', ')}; ${relation.name} keeps ${lhs.join(', ')} ` +
          `to join back (${formatFd(violation.fd)}).`,
      }
    }
  }
  return null
}

/** Every split from one table to `target`, in order. Empty when the table already meets it. */
export function normalize(
  relation: Relation,
  fds: readonly Fd[],
  target: TargetForm,
): DecompositionStep[] {
  const steps: DecompositionStep[] = []
  let relations: readonly Relation[] = [relation]
  const cache = new Map<string, Analysis>()
  for (let count = 0; count < MAX_STEPS; count += 1) {
    const step = decomposeStep(relations, fds, target, cache)
    if (!step) return steps
    steps.push(step)
    relations = step.after
  }
  throw new NormalizeError('The decomposition did not settle. Check the dependencies.')
}
