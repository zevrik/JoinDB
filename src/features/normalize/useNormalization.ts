import { useMemo } from 'react'
import { normalize } from '../../engine/normalize/decompose'
import { NORMALIZE_DEMOS, type NormalizeDemo } from '../../engine/normalize/demos'
import { lostDependencies, parseFds } from '../../engine/normalize/fds'
import { analyze } from '../../engine/normalize/normalForms'
import {
  NormalizeError,
  type Analysis,
  type DecompositionStep,
  type Fd,
  type Relation,
  type TargetForm,
} from '../../engine/normalize/types'
import type { Schema, Table } from '../../engine/schema/types'
import { sourceKey, useNormalizeStore, type NormalizeSource } from './normalizeStore'

export type NormalizationView = {
  source: NormalizeSource
  key: string
  relation: Relation
  demo: NormalizeDemo | null
  fdText: string
  /** The parsed dependencies, or the problem with the text. */
  fds: Fd[]
  fdError: { message: string; line: number | null } | null
  original: Analysis | null
  steps: DecompositionStep[]
  /** The splits shown so far: 0 is the whole table. */
  step: number
  relations: Relation[]
  analyses: Analysis[]
  lost: Fd[]
  problem: string | null
}

/** A starting point for a project table: its primary key determines every other column. */
export function starterFds(table: Table): string {
  const key = table.columns.filter((column) => column.primaryKey).map((column) => column.name)
  const rest = table.columns.filter((column) => !column.primaryKey).map((column) => column.name)
  const hint = '-- One dependency per line, e.g. zip -> city, state'
  return key.length > 0 && rest.length > 0
    ? `${hint}\n${key.join(', ')} -> ${rest.join(', ')}`
    : hint
}

function resolveSource(source: NormalizeSource | null, schema: Schema): NormalizeSource {
  if (source?.kind === 'demo') return source
  if (source && schema.tables.some((table) => table.id === source.tableId)) return source
  const first = schema.tables[0]
  return first ? { kind: 'project', tableId: first.id } : { kind: 'demo', id: 'enrollments' }
}

type Parsed = { fds: Fd[]; fdError: NormalizationView['fdError'] }
type Decomposed = { original: Analysis | null; steps: DecompositionStep[]; problem: string | null }

function parse(text: string, relation: Relation): Parsed {
  try {
    return { fds: parseFds(text, relation.attributes), fdError: null }
  } catch (caught) {
    const error = caught instanceof NormalizeError ? caught : new NormalizeError(String(caught))
    return { fds: [], fdError: { message: error.message, line: error.line } }
  }
}

function decompose(relation: Relation, parsed: Parsed, target: TargetForm): Decomposed {
  if (parsed.fdError) return { original: null, steps: [], problem: null }
  try {
    return {
      original: analyze(relation, parsed.fds),
      steps: normalize(relation, parsed.fds, target),
      problem: null,
    }
  } catch (caught) {
    return {
      original: null,
      steps: [],
      problem: caught instanceof Error ? caught.message : String(caught),
    }
  }
}

/**
 * Everything the lab shows, worked out from the store and the schema. Attribute-only: no rows.
 * Each stage is memoized on its own, so stepping through splits does not re-parse the text.
 */
export function useNormalization(schema: Schema): NormalizationView {
  const stored = useNormalizeStore((s) => s.source)
  const fdTexts = useNormalizeStore((s) => s.fdTexts)
  const target = useNormalizeStore((s) => s.target)
  const requestedStep = useNormalizeStore((s) => s.step)

  const base = useMemo(() => {
    const source = resolveSource(stored, schema)
    const key = sourceKey(source)
    const demo =
      source.kind === 'demo'
        ? (NORMALIZE_DEMOS.find((item) => item.id === source.id) ?? null)
        : null
    const table =
      source.kind === 'project'
        ? schema.tables.find((item) => item.id === source.tableId)
        : undefined
    const relation: Relation = demo
      ? { name: demo.name, attributes: demo.table.columns }
      : { name: table?.name ?? '', attributes: table?.columns.map((column) => column.name) ?? [] }
    const starter = demo?.fdText ?? (table ? starterFds(table) : '')
    return { source, key, demo, relation, starter }
  }, [stored, schema])

  const fdText = fdTexts[base.key] ?? base.starter
  const parsed = useMemo(() => parse(fdText, base.relation), [fdText, base.relation])
  const decomposed = useMemo(
    () => decompose(base.relation, parsed, target),
    [base.relation, parsed, target],
  )

  return useMemo(() => {
    const { steps } = decomposed
    const step = Math.min(requestedStep, steps.length)
    const relations = step === 0 ? [base.relation] : (steps[step - 1]?.after ?? [base.relation])
    const ready = decomposed.original !== null
    return {
      source: base.source,
      key: base.key,
      relation: base.relation,
      demo: base.demo,
      fdText,
      fds: parsed.fds,
      fdError: parsed.fdError,
      original: decomposed.original,
      steps,
      step,
      relations,
      analyses: ready ? relations.map((item) => analyze(item, parsed.fds)) : [],
      lost: ready
        ? lostDependencies(
            parsed.fds,
            relations.map((item) => item.attributes),
          )
        : [],
      problem: decomposed.problem,
    }
  }, [base, fdText, parsed, decomposed, requestedStep])
}
