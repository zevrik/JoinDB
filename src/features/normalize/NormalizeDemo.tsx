import { useMemo, useState } from 'react'
import { normalize } from '../../engine/normalize/decompose'
import { NORMALIZE_DEMOS } from '../../engine/normalize/demos'
import { lostDependencies, parseFds } from '../../engine/normalize/fds'
import { analyze } from '../../engine/normalize/normalForms'
import { reportOnData } from '../../engine/normalize/report'
import type { Relation, TargetForm } from '../../engine/normalize/types'
import styles from './NormalizeDemo.module.css'
import { RelationStage } from './RelationStage'
import { SplitControls } from './SplitControls'

const DEMO = NORMALIZE_DEMOS.find((demo) => demo.id === 'enrollments')

/**
 * The Normalize tab in miniature, for the home page: the course-enrollments table splits into
 * 2NF, 3NF or BCNF one step at a time. Every split comes from the engine, as in the workspace;
 * the state is its own, so trying it changes nothing a signed-in user has open.
 */
export function NormalizeDemo() {
  const [target, setTarget] = useState<TargetForm>('3NF')
  const [requested, setStep] = useState(0)

  const model = useMemo(() => {
    if (!DEMO) return null
    const relation: Relation = { name: DEMO.name, attributes: DEMO.table.columns }
    const fds = parseFds(DEMO.fdText, relation.attributes)
    const steps = normalize(relation, fds, target)
    const splits = steps.map((item) => item.after.map((after) => [...after.attributes]))
    return { relation, fds, steps, report: reportOnData(DEMO.table, fds, splits) }
  }, [target])

  const view = useMemo(() => {
    if (!model) return null
    const step = Math.min(requested, model.steps.length)
    const relations = step === 0 ? [model.relation] : (model.steps[step - 1]?.after ?? [])
    return {
      step,
      analyses: relations.map((relation) => analyze(relation, model.fds)),
      lost: lostDependencies(
        model.fds,
        relations.map((relation) => relation.attributes),
      ),
    }
  }, [model, requested])

  if (!model || !view) return null

  return (
    <div className={styles.demo}>
      <SplitControls
        target={target}
        onTargetChange={(next) => {
          setTarget(next)
          setStep(0)
        }}
        steps={model.steps}
        step={view.step}
        onStepChange={setStep}
        lost={view.lost}
        joinBack={model.report.joinBacks[view.step - 1] ?? null}
      />
      <RelationStage
        analyses={view.analyses}
        latest={model.steps[view.step - 1] ?? null}
        sample={model.report.sample}
        rowCount={model.report.rowCount}
      />
    </div>
  )
}
