import { useId } from 'react'
import type { ColumnSummary } from '../../engine/data/summarizeDataset'
import type { GeneratorSpec } from '../../engine/data/types'
import type { Column, Table } from '../../engine/schema/types'
import styles from './ColumnGenerator.module.css'
import { DistributionChart } from './DistributionChart'
import { GeneratorFields } from './GeneratorFields'
import { choiceOf, GENERATOR_GROUPS, specForChoice } from './generatorChoices'

type ColumnGeneratorProps = {
  table: Table
  column: Column
  spec: GeneratorSpec
  summary: ColumnSummary | undefined
  rowCount: number
  version: number
  onChange: (spec: GeneratorSpec) => void
}

/** One column: what fills it, its settings, and the shape of the values it got. */
export function ColumnGenerator(props: ColumnGeneratorProps) {
  const { table, column, spec, summary, rowCount, version, onChange } = props
  const selectId = useId()
  const badges = [
    column.primaryKey && 'PK',
    column.references && 'FK',
    column.unique && 'UQ',
    column.notNull && 'NN',
  ].filter((badge): badge is string => Boolean(badge))

  return (
    <li className={styles.column}>
      <div className={styles.identity}>
        <span className={styles.name}>{column.name}</span>
        <span className={styles.type}>{column.dataType}</span>
        {badges.length > 0 && (
          <span className={styles.badges}>
            {badges.map((badge) => (
              <span key={badge} className={styles.badge} data-kind={badge}>
                {badge}
              </span>
            ))}
          </span>
        )}
      </div>

      <div className={styles.settings}>
        <label className={styles.selectLabel} htmlFor={selectId}>
          Generator for {column.name}
        </label>
        {spec.kind === 'foreignKey' ? (
          <select id={selectId} className={styles.select} disabled value="fk">
            <option value="fk">
              Foreign key → {column.references?.table}.{column.references?.column}
            </option>
          </select>
        ) : (
          <select
            id={selectId}
            className={styles.select}
            value={choiceOf(spec)}
            onChange={(event) => onChange(specForChoice(event.target.value, table, column))}
          >
            {GENERATOR_GROUPS.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.choices.map((choice) => (
                  <option key={choice.value} value={choice.value}>
                    {choice.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        )}
        <GeneratorFields column={column} spec={spec} onChange={onChange} />
      </div>

      <div className={styles.distribution}>
        {summary ? (
          <DistributionChart
            columnName={column.name}
            distribution={summary.distribution}
            total={rowCount - summary.nulls}
            version={version}
          />
        ) : (
          <p className={styles.pending}>Generating…</p>
        )}
      </div>
    </li>
  )
}
