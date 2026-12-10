import { useDataConfig } from '../data'
import { useSchemaStore } from '../schema'
import { AnalysisCard } from './AnalysisCard'
import { FdPanel } from './FdPanel'
import styles from './NormalizeLab.module.css'
import { normalizeStore, useNormalizeStore } from './normalizeStore'
import { RelationStage } from './RelationStage'
import { SourcePicker } from './SourcePicker'
import { SplitControls } from './SplitControls'
import { useDataReport } from './useDataReport'
import { useNormalization } from './useNormalization'

/** Phase 9: declare functional dependencies, check them on the data, and split a table step by step. */
export function NormalizeLab() {
  const schema = useSchemaStore((s) => s.schema)
  const config = useDataConfig()
  const target = useNormalizeStore((s) => s.target)
  const { setSource, setFdText, setTarget, setStep } = normalizeStore.getState()
  const view = useNormalization(schema)
  const data = useDataReport(view, schema, config)
  const report = data.report
  const latest = view.steps[view.step - 1] ?? null

  return (
    <div className={styles.lab}>
      <aside className={styles.side} aria-label="Table and dependencies">
        <SourcePicker schema={schema} source={view.source} onChange={setSource} />
        {view.demo && <p className={styles.summary}>{view.demo.summary}</p>}
        {view.source.kind === 'project' && (
          <p className={styles.summary}>
            Your own tables usually start in good shape. The demos show tables built to need
            splitting.
          </p>
        )}
        <FdPanel
          columns={view.relation.attributes}
          text={view.fdText}
          onTextChange={(text) => setFdText(view.key, text)}
          error={view.fdError}
          fds={view.fds}
          data={data}
        />
      </aside>

      <section className={styles.main} aria-label="Normalization">
        {view.problem && <p className={styles.error}>{view.problem}</p>}
        {view.fdError && (
          <div className={styles.placeholder}>
            <p>Fix the dependency list to see the table&apos;s normal form.</p>
          </div>
        )}
        {view.original && (
          <>
            <AnalysisCard analysis={view.original} />
            <SplitControls
              target={target}
              onTargetChange={setTarget}
              steps={view.steps}
              step={view.step}
              onStepChange={setStep}
              lost={view.lost}
              joinBack={report?.joinBacks[view.step - 1] ?? null}
            />
            <RelationStage
              analyses={view.analyses}
              latest={latest}
              sample={report?.sample ?? null}
              rowCount={report?.rowCount ?? null}
            />
          </>
        )}
      </section>
    </div>
  )
}
